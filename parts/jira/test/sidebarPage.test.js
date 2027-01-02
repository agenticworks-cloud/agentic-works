'use strict';
// The sidebar page script, run in jsdom with a fake acquireVsCodeApi.
const test = require('node:test'); const assert = require('node:assert');
const fs = require('fs'); const path = require('path');
const { JSDOM } = require('jsdom');

const ROW_CHAT = fs.readFileSync(path.join(__dirname, '..', 'media', 'rowChat.js'), 'utf8');
const SCRIPT = fs.readFileSync(path.join(__dirname, '..', 'media', 'sidebar.js'), 'utf8');
const CSS = fs.readFileSync(path.join(__dirname, '..', 'media', 'sidebar.css'), 'utf8');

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

// `width`: the view's width as the page loads (jsdom's 1024 otherwise)
function page(saved0, width) {
  const dom = new JSDOM('<!doctype html><body></body>', { runScripts: 'outside-only' });
  const w = dom.window, posted = []; let saved = saved0;
  const opened = vscodeOpens(w);
  w.acquireVsCodeApi = () => ({ postMessage: (m) => posted.push(JSON.parse(JSON.stringify(m))), getState: () => saved, setState: (s) => { saved = s; } });
  const timers = new Map(); let tn = 0, clock = 0;   // a clock the tests drive: advance(ms) runs what falls due
  w.setTimeout = (fn, ms) => { timers.set(++tn, { fn, at: clock + ms }); return tn; };
  w.clearTimeout = (id) => { timers.delete(id); };
  const advance = (ms) => { clock += ms; for (const [id, t] of [...timers]) if (t.at <= clock) { timers.delete(id); t.fn(); } };
  if (width) w.innerWidth = width;
  w.eval(ROW_CHAT); w.eval(SCRIPT);
  const send = (data) => w.dispatchEvent(new w.MessageEvent('message', { data }));
  return { w, d: w.document, posted, send, advance, opened, saved: () => saved };
}
const node = (key, summary, o) => Object.assign({ key, summary, who: 'Ann', status: 'To Do', done: false, mine: false, kind: 'task', children: [] }, o);
const tree = () => [{ id: 'g', title: 'Epics', nodes: [
  node('DEMO-1', 'Alpha epic', { kind: 'epic', children: [
    node('DEMO-2', 'Build the widget', { children: [node('DEMO-3', 'Wire the flange', { mine: true, kind: 'subtask' })] }),
    node('DEMO-4', 'Paint it', { done: true, status: 'Done' })] }),
  node('DEMO-5', 'Beta epic', { kind: 'epic', children: [node('DEMO-6', 'Other work')] })] }];
const state = (o) => Object.assign({ type: 'state', signedIn: true, account: 'ann@example.com', accountTip: 'Signed in as ann@example.com (API token)', projects: [{ key: 'DEMO', name: 'Demo' }, { key: 'OTH', name: 'Other' }],
  project: 'DEMO', quarters: [{ id: 'FY2027Q1', label: 'Q1 FY27' }, { id: 'any', label: 'Any quarter' }], quarter: 'FY2027Q1', mode: 'mine', groups: tree(), events: {}, note: null, error: null }, o);
const rows = (p) => [...p.d.querySelectorAll('.tree .row')];
const keys = (p) => rows(p).map((r) => r.dataset.key);
const search = (p, text) => { const i = p.d.querySelector('input.search'); i.value = text; i.dispatchEvent(new p.w.Event('input', { bubbles: true })); };
// the tree shows one path at a time: a ticket's chip, › before its key, goes down into it, the path row above goes back
// up
const drill = (p, ...ks) => { for (const k of ks) p.d.querySelector(`.row[data-key="${k}"] .drill`).click(); };
const crumbs = (p) => p.d.querySelector('.tree .crumbs');
// what is in a row but the button of its Claude chat, which has no words and, below, tests of its own
const inRow = (r) => [...r.children].filter((c) => c.className !== 'rowchat');
// the path row's pieces, in order: the chips, the › between them, then the key you are in and its title, out of the box
// they share
const crumbBits = (p) => [...crumbs(p).children].flatMap((c) => (c.className === 'ticket' ? inRow(c) : [c]));
// "Mine › DEMO-1 › DEMO-2", a space, then the open ticket's title
const crumbText = (p) => crumbBits(p).map((c) => c.textContent).join(' ');
// a row's cells, in order; in search a match with a path has them in a box after it
const cellsOf = (r) => inRow(r.querySelector('.ticket') || r);

test('asks for state when ready', () => { assert.deepStrictEqual(page().posted[0], { type: 'ready' }); });

test('state renders groups with mine and other classes', () => {
  const p = page(); p.send(state({ columns: ['key', 'summary', 'assignee', 'status'] }));
  // the top level: the epics only, Mine as All
  assert.deepStrictEqual(keys(p), ['DEMO-1', 'DEMO-5']);
  const by = (k) => p.d.querySelector(`.row[data-key="${k}"]`);
  drill(p, 'DEMO-1', 'DEMO-2');
  assert.deepStrictEqual(keys(p), ['DEMO-3']);
  assert.ok(by('DEMO-3').classList.contains('mine'));
  assert.strictEqual(by('DEMO-3').querySelector('.col-assignee').textContent, 'me');
  assert.ok(by('DEMO-3').querySelector('.col-assignee').classList.contains('me'));
  assert.strictEqual(by('DEMO-3').querySelector('.col-summary').textContent, 'Wire the flange');
  p.d.querySelector('.crumbs [data-up="1"]').click();
  assert.deepStrictEqual(keys(p), ['DEMO-2', 'DEMO-4']);
  assert.ok(by('DEMO-2').classList.contains('other'));
  assert.ok(by('DEMO-4').classList.contains('done'));
  assert.strictEqual(by('DEMO-2').querySelector('.col-assignee').textContent, 'Ann');
  assert.ok(!by('DEMO-2').querySelector('.col-assignee').classList.contains('me'));
  assert.strictEqual(by('DEMO-2').querySelector('.col-status').textContent, '', 'To Do shows no status');
  assert.strictEqual(by('DEMO-4').querySelector('.col-status').textContent, 'Done');
});

test('controls: mode, project and quarter post messages', () => {
  const p = page(); p.send(state());
  const sel = (c) => p.d.querySelector('select.' + c);
  assert.strictEqual(p.d.querySelector('input.project').value, 'DEMO — Demo'); assert.strictEqual(sel('quarter').value, 'FY2027Q1');
  sel('quarter').value = 'any'; sel('quarter').dispatchEvent(new p.w.Event('change'));
  p.d.querySelector('.controls .mode-other').click();
  assert.deepStrictEqual(p.posted.slice(1), [{ type: 'setPeriod', id: 'any' }, { type: 'setMode', mode: 'all' }]);
});

const acct = (p) => p.d.querySelector('.account');
const mode = (p) => p.d.querySelector('.controls .mode');
// Sean, 2026-12-23: it changes only the list below, so it sits beside the period picker; at the end of the account line a
// narrow sidebar cut it off
test('Mine | All: beside the period picker, the current one bold, the other a link; the account line is the account alone', () => {
  const p = page(); p.send(state());
  assert.strictEqual(acct(p).textContent, 'ann@example.com');
  assert.strictEqual(mode(p).textContent, 'Mine | All');
  assert.strictEqual(mode(p).previousElementSibling, p.d.querySelector('select.quarter'), 'in the picker\'s own row, after it');
  const cur = mode(p).querySelector('.mode-current'), other = mode(p).querySelector('.mode-other');
  assert.deepStrictEqual([cur.tagName, cur.textContent, other.tagName, other.type, other.textContent], ['SPAN', 'Mine', 'BUTTON', 'button', 'All']);
  p.send(state({ mode: 'all' }));
  assert.strictEqual(mode(p).textContent, 'All | Mine');
  assert.strictEqual(mode(p).querySelector('.mode-current').textContent, 'All'); assert.strictEqual(mode(p).querySelector('.mode-other').textContent, 'Mine');
  assert.strictEqual(acct(p).textContent, 'ann@example.com');
});

// it is a button that stays the same one, so the browser makes one click of a press of Enter or Space on it
test('Mine | All: the link posts setMode, and has the keyboard\'s focus still when the other list shows', () => {
  const p = page(); p.send(state());
  const link = mode(p).querySelector('.mode-other');
  link.focus(); link.click();
  assert.deepStrictEqual(p.posted.slice(1), [{ type: 'setMode', mode: 'all' }]);
  p.send(state({ mode: 'all' }));
  assert.strictEqual(p.d.activeElement, link); assert.strictEqual(link.textContent, 'Mine');
  link.click();
  assert.deepStrictEqual(p.posted.slice(2), [{ type: 'setMode', mode: 'mine' }]);
});

test('Mine | All: gone with the pickers while signed out', () => {
  const p = page(); p.send(state());
  const hiddenBy = () => mode(p).closest('[hidden]');
  assert.strictEqual(hiddenBy(), null);
  p.send(state({ signedIn: false }));
  assert.strictEqual(hiddenBy(), p.d.querySelector('.controls')); assert.strictEqual(acct(p).hidden, true);
  p.send(state({ account: 'Signing in…', accountTip: null }));
  assert.strictEqual(acct(p).textContent, 'Signing in…'); assert.strictEqual(hiddenBy(), null);
});

test('with the style sheet, a narrow sidebar takes the room from the period picker, never from Mine | All', () => {
  const p = page(), sheet = p.d.createElement('style'); sheet.textContent = CSS; p.d.head.append(sheet);
  p.send(state());
  const of = (e) => { const s = p.w.getComputedStyle(e); return [s.flexGrow, s.flexShrink, s.minWidth]; };
  assert.strictEqual(p.w.getComputedStyle(mode(p).parentElement).display, 'flex');
  assert.deepStrictEqual(of(p.d.querySelector('select.quarter')), ['1', '1', '0px']);
  assert.deepStrictEqual(of(mode(p)).slice(0, 2), ['0', '0']); assert.strictEqual(p.w.getComputedStyle(mode(p)).whiteSpace, 'nowrap');
});

test('with the style sheet, the current of Mine | All is bold, and the other looks like a link, not a button', () => {
  const p = page(), sheet = p.d.createElement('style'); sheet.textContent = CSS; p.d.head.append(sheet);
  p.send(state());
  const [cur, other] = ['current', 'other'].map((c) => p.w.getComputedStyle(mode(p).querySelector('.mode-' + c)));
  assert.deepStrictEqual([cur.fontWeight, cur.textDecoration], ['700', '']);
  assert.notStrictEqual(other.fontWeight, '700');
  assert.deepStrictEqual([other.color.toLowerCase(), other.textDecoration, other.paddingLeft, other.background], ['var(--vscode-textlink-foreground)', 'underline', '0px', 'rgba(0, 0, 0, 0)']);
});

test('clicking a row opens its key; clicking its chip goes down into it instead', () => {
  const p = page(); p.send(state());
  p.d.querySelector('.row[data-key="DEMO-1"] .col-summary').click();
  assert.deepStrictEqual(p.posted.pop(), { type: 'open', key: 'DEMO-1' });
  const n = p.posted.length;
  drill(p, 'DEMO-5');
  assert.strictEqual(p.posted.length, n);
  assert.deepStrictEqual(keys(p), ['DEMO-6']);
});

// Sean, 2026-12-15, quoted in full in note 410 ("One path at a time"): "the jira tree for jira sidebar looks very
// ugly. … so no indentation, and always show one path to the child leaves", and then "why do we need < there?"
test('one path at a time: a row above the children names it, Mine or All first, then the keys, the last with its title', () => {
  const p = page(); p.send(state({ mode: 'all', columns: ['key', 'summary'] }));
  assert.strictEqual(crumbs(p), null, 'no path row at the top');
  drill(p, 'DEMO-1');
  assert.strictEqual(crumbText(p), 'All › DEMO-1 Alpha epic');
  assert.deepStrictEqual(keys(p), ['DEMO-2', 'DEMO-4'], 'the other epics are gone, the children shown');
  drill(p, 'DEMO-2');
  assert.strictEqual(crumbText(p), 'All › DEMO-1 › DEMO-2 Build the widget');
  assert.deepStrictEqual(keys(p), ['DEMO-3']);
  assert.ok(rows(p).every((r) => r.firstElementChild.classList.contains('col-key')), 'each row starts with its key');
  assert.strictEqual(p.d.querySelector('.tree').firstChild, crumbs(p), 'the path row comes first');
  p.send(state({ columns: ['key', 'summary'] }));
  assert.strictEqual(crumbText(p), 'Mine › DEMO-1 › DEMO-2 Build the widget', 'it starts with the view it is in');
});

// Sean, 2026-12-21, quoted in note 410 ("A chip for each step, and › before a key that goes in"): "can we have
// separet background between Mine and [the key]. then [it] should not be clickable as it does not change anything",
// then "let's not do grey subject line links, only the ticket number is grey". And 2026-12-22 ("The title opens its
// ticket again"): "[the key]'s subject line is not clickable on the jira sidebar"
test('the path row: All and each key above go back up; the key you are in does nothing; its title opens that ticket', () => {
  const g = [{ id: 'g', title: 'Epics', nodes: [node('DEMO-1', 'Alpha epic', { kind: 'epic', children: [
    node('DEMO-2', 'Build the widget', { children: [node('DEMO-3', 'Wire the flange', { children: [node('DEMO-30', 'Bend it')] })] })] })] }];
  const p = page(); p.send(state({ mode: 'all', groups: g })); drill(p, 'DEMO-1', 'DEMO-2', 'DEMO-3');
  assert.strictEqual(crumbText(p), 'All › DEMO-1 › DEMO-2 › DEMO-3 Wire the flange');
  const n = p.posted.length, opened = () => p.posted.slice(n);
  p.d.querySelector('.crumbs .here').click();
  assert.deepStrictEqual(keys(p), ['DEMO-30'], 'the key you are in: still under DEMO-3');
  assert.deepStrictEqual(opened(), [], 'and nothing opens');
  // the title's words are what a click lands on; the button around them is what a key press reaches
  p.d.querySelector('.crumbs .title').click();
  assert.deepStrictEqual(opened(), [{ type: 'open', key: 'DEMO-3' }], 'the title opens the ticket you are in, not one above it');
  assert.deepStrictEqual(keys(p), ['DEMO-30'], 'and the list stays under DEMO-3');
  p.d.querySelector('.crumbs .name').click();
  assert.deepStrictEqual(opened().slice(1), [{ type: 'open', key: 'DEMO-3' }], 'so does its button');
  p.d.querySelector('.crumbs [data-up="2"]').click();
  assert.deepStrictEqual(keys(p), ['DEMO-3']); assert.strictEqual(crumbText(p), 'All › DEMO-1 › DEMO-2 Build the widget');
  p.d.querySelector('.crumbs .title').click();
  assert.deepStrictEqual(opened().slice(2), [{ type: 'open', key: 'DEMO-2' }], 'a level up, the title opens that level\'s ticket');
  p.d.querySelector('.crumbs [data-up="1"]').click();
  assert.deepStrictEqual(keys(p), ['DEMO-2']); assert.strictEqual(crumbText(p), 'All › DEMO-1 Alpha epic');
  p.d.querySelector('.crumbs [data-up="0"]').click();
  assert.deepStrictEqual(keys(p), ['DEMO-1']); assert.strictEqual(crumbs(p), null);
  assert.strictEqual(opened().length, 3, 'going up opens nothing');
});

test('the path row: a chip for each step, All and the keys above it buttons, the key you are in not, then the title, a button that opens its ticket', () => {
  const p = page(); p.send(state({ mode: 'all' })); drill(p, 'DEMO-1', 'DEMO-2');
  const kids = crumbBits(p);
  assert.deepStrictEqual(kids.map((c) => [c.tagName, c.className, c.textContent]), [
    ['BUTTON', 'crumb', 'All'], ['SPAN', 'sep', '›'], ['BUTTON', 'crumb', 'DEMO-1'], ['SPAN', 'sep', '›'], ['SPAN', 'here', 'DEMO-2'], ['BUTTON', 'name', 'Build the widget']]);
  assert.deepStrictEqual(kids.filter((c) => c.tagName === 'BUTTON').map((b) => [b.type, b.dataset.up, b.dataset.open]),
    [['button', '0', undefined], ['button', '1', undefined], ['button', undefined, 'DEMO-2']], 'the chips go up and open nothing; the title opens and goes nowhere');
  const [here, name] = kids.slice(-2);
  assert.strictEqual(here.getAttribute('aria-current'), 'location', 'the key you are in says it is where you are');
  assert.strictEqual(here.dataset.open, undefined, 'and opens nothing');
  assert.strictEqual(here.title, 'DEMO-2 · -\nBuild the widget\nAssignee: Unassigned\nStatus: -', 'it says what the ticket is');
  assert.strictEqual(name.title, here.title, 'so does the title');
  assert.deepStrictEqual([...name.children].map((c) => [c.tagName, c.className, c.textContent]), [['SPAN', 'title', 'Build the widget']], 'the title\'s words are cut short inside its button');
});

test('the path is kept across updates; a ticket gone from it leaves the nearest one still there', () => {
  const p = page(); p.send(state({ mode: 'all' })); drill(p, 'DEMO-1', 'DEMO-2');
  p.send(state({ mode: 'all' }));
  assert.deepStrictEqual(keys(p), ['DEMO-3'], 'kept across an update');
  const p2 = page(p.saved()); p2.send(state({ mode: 'all' }));
  assert.deepStrictEqual(keys(p2), ['DEMO-3'], 'and across a reload, from the saved state');
  const g = tree(); g[0].nodes[0].children[0].children = [];   // DEMO-2 has no sub-tasks now
  p.send(state({ mode: 'all', groups: g }));
  assert.deepStrictEqual(keys(p), ['DEMO-2', 'DEMO-4']); assert.strictEqual(crumbText(p), 'All › DEMO-1 Alpha epic');
  p.send(state({ mode: 'all', groups: [{ id: 'g', title: 'Epics', nodes: [node('DEMO-5', 'Beta epic', { kind: 'epic', children: [node('DEMO-6', 'Other work')] })] }] }));
  assert.deepStrictEqual(keys(p), ['DEMO-5'], 'the epic is gone: the top');
  assert.strictEqual(crumbs(p), null);
});

test('a ticket gone from deeper in the path leaves the level above it, not the top', () => {
  const p = page(); p.send(state({ mode: 'all' })); drill(p, 'DEMO-1', 'DEMO-2');
  const g = tree(); g[0].nodes[0].children.splice(0, 1);   // DEMO-2 is gone from Alpha epic
  p.send(state({ mode: 'all', groups: g }));
  assert.deepStrictEqual(keys(p), ['DEMO-4']); assert.strictEqual(crumbText(p), 'All › DEMO-1 Alpha epic');
});

test('the rows under a path show no path of their own: the path row above names it once', () => {
  const p = page(); p.send(state({ mode: 'all' })); drill(p, 'DEMO-1', 'DEMO-2');
  assert.deepStrictEqual(keys(p), ['DEMO-3']);
  assert.strictEqual(p.d.querySelector('.tree .row .path'), null);
});

test("the path row's last title drops the label it shares with the ticket above it, as a row's title does", () => {
  const g = [{ id: 'g', title: 'Epics', nodes: [node('DEMO-7', 'Widgets: the launch', { kind: 'epic', children: [
    node('DEMO-8', 'Widgets: build the frame', { children: [node('DEMO-9', 'Widgets: weld it')] })] })] }];
  const p = page(); p.send(state({ mode: 'all', columns: ['key', 'summary'], groups: g }));
  drill(p, 'DEMO-7');
  assert.strictEqual(crumbText(p), 'All › DEMO-7 Widgets: the launch', 'an epic, first in the path, keeps its whole title');
  drill(p, 'DEMO-8');
  assert.strictEqual(crumbText(p), 'All › DEMO-7 › DEMO-8 build the frame');
});

test('inside an epic the group headings go; at the top they show', () => {
  const two = [{ id: 'u', title: 'Unclaimed', nodes: [tree()[0].nodes[0]] }, { id: 'c', title: 'Claimed', nodes: [tree()[0].nodes[1]] }];
  const p = page(); p.send(state({ mode: 'all', groups: two }));
  assert.deepStrictEqual([...p.d.querySelectorAll('.tree .section')].map((s) => s.textContent), ['Unclaimed', 'Claimed']);
  drill(p, 'DEMO-5');
  assert.strictEqual(p.d.querySelector('.tree .section'), null);
  assert.deepStrictEqual(keys(p), ['DEMO-6']);
});

test('search lists every match flat, each after its path, and the path goes there', () => {
  const p = page(); p.send(state({ mode: 'all', columns: ['key', 'summary'] }));
  drill(p, 'DEMO-5');
  search(p, 'flange');
  assert.deepStrictEqual(keys(p), ['DEMO-3'], 'the whole tree is searched, not only the path shown');
  assert.strictEqual(crumbs(p), null);
  const pathOf = (k) => p.d.querySelector(`.row[data-key="${k}"] .path`);
  assert.strictEqual(pathOf('DEMO-3').textContent, 'DEMO-1 › DEMO-2 ›');
  search(p, 'i');   // all but Other work, in tree order
  assert.deepStrictEqual(keys(p), ['DEMO-1', 'DEMO-2', 'DEMO-3', 'DEMO-4', 'DEMO-5']);
  assert.strictEqual(pathOf('DEMO-1'), null, 'an epic has no path');
  assert.ok(rows(p).every((r) => r.firstElementChild.classList.contains(pathOf(r.dataset.key) ? 'path' : 'col-key')), 'flat: a match starts with its path, or its key');
  search(p, '');
  assert.deepStrictEqual(keys(p), ['DEMO-6'], 'cleared: back on the path');
  search(p, 'flange');
  const n = p.posted.length;
  pathOf('DEMO-3').click();
  assert.strictEqual(p.posted.length, n, 'the path opens no ticket');
  assert.strictEqual(p.d.querySelector('input.search').value, '');
  assert.deepStrictEqual(keys(p), ['DEMO-3']); assert.strictEqual(crumbText(p), 'All › DEMO-1 › DEMO-2 Build the widget');
  search(p, 'widget'); drill(p, 'DEMO-2');
  assert.strictEqual(p.d.querySelector('input.search').value, '', 'a match\'s chip goes into it too');
  assert.deepStrictEqual(keys(p), ['DEMO-3']);
  search(p, 'flange');
  p.d.querySelector('.row[data-key="DEMO-3"] .col-summary').click();
  assert.deepStrictEqual(p.posted.slice(n), [{ type: 'open', key: 'DEMO-3' }], 'the rest of a match opens its ticket');
  assert.strictEqual(p.d.querySelector('input.search').value, 'flange', 'and the search stays');
});

test('search: a plain match\'s path ends with ›; a match with tickets under it ends the path with its chip', () => {
  const p = page(); p.send(state({ mode: 'all', columns: ['key', 'summary'] }));
  const row = (k) => p.d.querySelector(`.row[data-key="${k}"]`);
  search(p, 'flange');
  assert.strictEqual(row('DEMO-3').querySelector('.path').textContent, 'DEMO-1 › DEMO-2 ›');
  search(p, 'widget');
  assert.strictEqual(row('DEMO-2').querySelector('.path').textContent, 'DEMO-1', 'the chip\'s own › ends it');
  assert.ok(cellsOf(row('DEMO-2'))[0].classList.contains('drill'), 'the chip right after it');
});

test('unknown key offers Open KEY', () => {
  const p = page(); p.send(state());
  search(p, 'demo-123');
  const r = p.d.querySelector('.row.open-key');
  assert.strictEqual(r.textContent, 'Open DEMO-123');
  r.click();
  assert.deepStrictEqual(p.posted.pop(), { type: 'open', key: 'DEMO-123' });
  search(p, 'DEMO-3');
  assert.strictEqual(p.d.querySelector('.row.open-key'), null, 'a key in the tree gets no Open row');
});

test('a summary with markup renders as text', () => {
  const p = page();
  const g = [{ id: 'g', title: 'T', nodes: [node('DEMO-9', '<img src=x onerror=alert(1)><b>hi</b>', { kind: 'epic' })] }];
  p.send(state({ groups: g, mode: 'all' }));
  assert.strictEqual(p.d.querySelector('.row .col-summary').textContent, '<img src=x onerror=alert(1)><b>hi</b>');
  assert.strictEqual(p.d.querySelector('.tree img'), null);
  assert.strictEqual(p.d.querySelector('.tree b'), null);
  assert.ok(!/innerHTML|insertAdjacentHTML/.test(SCRIPT));
});

test('pulse and bold classes from events', () => {
  const p = page();
  p.send(state({ mode: 'all', events: { 'DEMO-1': { bold: true, mention: true }, 'DEMO-5': { newEpic: true, bold: true } } }));
  const e1 = p.d.querySelector('.row[data-key="DEMO-1"]'), e5 = p.d.querySelector('.row[data-key="DEMO-5"]');
  assert.ok(e1.classList.contains('pulse') && e1.classList.contains('bold'));
  assert.ok(e5.classList.contains('new') && e5.classList.contains('bold') && !e5.classList.contains('pulse'));
  assert.strictEqual(e5.querySelector('.newmark').textContent, 'new');
  assert.strictEqual(e1.querySelector('.newmark'), null);
  assert.ok(/\.row\.pulse[^{]*\{[^}]*animation:\s*pulse/.test(CSS));
  assert.ok(/prefers-reduced-motion: reduce\)[\s\S]*\.row\.pulse[^{]*\{[^}]*animation:\s*none/.test(CSS));
});

test('signed out shows error and Sign In', () => {
  const p = page(); p.send(state({ signedIn: false, error: 'API token rejected: Jira: Sign In again', groups: [] }));
  assert.strictEqual(p.d.querySelector('.error').textContent, 'API token rejected: Jira: Sign In again');
  p.d.querySelector('button.signin').click();
  assert.deepStrictEqual(p.posted.pop(), { type: 'signIn' });
  assert.strictEqual(p.d.querySelector('.tree .row'), null);
});

const formState = (o) => state(Object.assign({ signedIn: false, error: 'Sign in to Jira', groups: [], signInForm: true, formOpen: false, site: 'https://example.atlassian.net' }, o));
const fld = (p, id) => p.d.getElementById('signin-' + id);
const fillIn = (p, id, v) => { const i = fld(p, id); i.value = v; i.dispatchEvent(new p.w.Event('input', { bubbles: true })); };

test('signed out without a token file: the form, labelled, site prefilled, in place of the Sign In button', () => {
  const p = page(); p.send(formState());
  const f = p.d.querySelector('form.signin-form');
  assert.ok(!f.hidden); assert.ok(p.d.querySelector('button.signin').hidden);
  assert.strictEqual(fld(p, 'site').value, 'https://example.atlassian.net');
  assert.strictEqual(fld(p, 'site').placeholder, 'https://yourcompany.atlassian.net');
  assert.strictEqual(fld(p, 'token').type, 'password');
  for (const [id, label] of [['site', 'Site URL'], ['email', 'Atlassian account email'], ['token', 'API token']]) {
    assert.strictEqual(p.d.querySelector(`label[for="signin-${id}"]`).textContent, label);
  }
  assert.ok(p.d.querySelector('.signin-cancel').hidden, 'no Cancel while signed out');
  assert.strictEqual(p.d.querySelector('.tree .row'), null);
  // no site set: empty, and what Sean typed survives a state update
  const q = page(); q.send(formState({ site: '' }));
  assert.strictEqual(fld(q, 'site').value, '');
  fillIn(q, 'site', 'https://mine.atlassian.net'); q.send(formState({ site: '' }));
  assert.strictEqual(fld(q, 'site').value, 'https://mine.atlassian.net');
});

test('the form: Enter submits once, the button is busy until the answer, errors show inline, success clears the token', () => {
  const p = page(); p.send(formState());
  fillIn(p, 'email', 'ann@example.com'); fillIn(p, 'token', 'tok-1');
  fld(p, 'email').dispatchEvent(new p.w.KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }));
  assert.deepStrictEqual(p.posted.at(-1), { type: 'signInForm', site: 'https://example.atlassian.net', email: 'ann@example.com', token: 'tok-1' });
  const btn = p.d.querySelector('.signin-submit');
  assert.ok(btn.disabled); assert.strictEqual(btn.textContent, 'Checking…');
  assert.strictEqual(p.d.querySelector('form.signin-form').getAttribute('aria-busy'), 'true');
  const n = p.posted.length;
  p.d.querySelector('form.signin-form').dispatchEvent(new p.w.Event('submit', { cancelable: true }));
  assert.strictEqual(p.posted.length, n, 'no second submit while busy');
  p.send({ type: 'signInResult', ok: false, error: "Couldn't sign in: the email or API token was rejected" });
  const err = p.d.querySelector('.signin-error');
  assert.ok(!err.hidden); assert.strictEqual(err.textContent, "Couldn't sign in: the email or API token was rejected");
  assert.strictEqual(err.getAttribute('role'), 'alert');
  assert.strictEqual(fld(p, 'token').getAttribute('aria-describedby'), 'signin-error');
  assert.ok(!btn.disabled); assert.strictEqual(btn.textContent, 'Sign in');
  assert.strictEqual(fld(p, 'token').value, 'tok-1', 'kept to fix and retry');
  btn.click();
  assert.strictEqual(p.posted.at(-1).type, 'signInForm');
  assert.ok(err.hidden, 'a new try clears the error');
  p.send({ type: 'signInResult', ok: true, error: null });
  assert.strictEqual(fld(p, 'token').value, '');
  p.send(state());
  assert.ok(p.d.querySelector('form.signin-form').hidden, 'signed in: the tree, no form');
  assert.deepStrictEqual(keys(p), ['DEMO-1', 'DEMO-5']);
});

// 2026-12-05, after the same in a Teams tab: the host opened the page too, with openExternal, which asks first for a
// domain VS Code doesn't trust
test('the form: Create one opens the API token page once, by VS Code; focusSignIn focuses the first empty field', () => {
  const p = page(); p.send(formState());
  const a = p.d.querySelector('a.create-token');
  assert.strictEqual(a.textContent, 'Create one');
  assert.strictEqual(a.href, 'https://id.atlassian.com/manage-profile/security/api-tokens');
  const before = p.posted.length;
  a.dispatchEvent(new p.w.MouseEvent('click', { bubbles: true, cancelable: true }));
  assert.deepStrictEqual([p.opened, p.posted.slice(before)], [['https://id.atlassian.com/manage-profile/security/api-tokens'], []], 'VS Code opens it; the host is not asked to as well');
  p.send({ type: 'focusSignIn' });
  assert.strictEqual(p.d.activeElement, fld(p, 'email'), 'the site is filled in: the email');
  fillIn(p, 'email', 'ann@example.com'); fillIn(p, 'token', 't');
  p.send({ type: 'focusSignIn' });
  assert.strictEqual(p.d.activeElement, p.d.querySelector('.signin-submit'), 'all filled: the Sign in button');
});

test('with a token file: the Sign In button, no form; while signed in the form shows only when asked, with Cancel', () => {
  const p = page(); p.send(formState({ signInForm: false }));
  assert.ok(p.d.querySelector('form.signin-form').hidden);
  p.d.querySelector('button.signin').click();
  assert.deepStrictEqual(p.posted.pop(), { type: 'signIn' });
  const q = page(); q.send(state({ signInForm: true, formOpen: false }));
  assert.ok(q.d.querySelector('form.signin-form').hidden);
  q.send(state({ signInForm: true, formOpen: true }));
  assert.ok(!q.d.querySelector('form.signin-form').hidden);
  assert.ok(q.d.querySelector('button.signin').hidden);
  q.d.querySelector('.signin-cancel').click();
  assert.deepStrictEqual(q.posted.pop(), { type: 'signInCancel' });
});

test('no project chosen asks to pick one; note shows', () => {
  const p = page(); p.send(state({ project: null, groups: [], note: 'Offline, retrying' }));
  assert.ok(p.d.querySelector('.tree').textContent.includes('Pick a project'));
  assert.strictEqual(p.d.querySelector('.note').textContent, 'Offline, retrying');
});

const searches = (p) => p.posted.filter((m) => m.type === 'search');
const results = (p, id, items, query = 'widget') => p.send({ type: 'searchResults', id, query, items });
const item = (key, summary, o) => Object.assign({ key, summary, who: 'Bo', status: 'In Progress', mine: false }, o);
const jiraRows = (p) => {   // the rows after the "Jira results" heading
  const kids = [...p.d.querySelector('.tree').children]; const at = kids.findIndex((k) => k.textContent === 'Jira results');
  return at < 0 ? [] : kids.slice(at + 1).filter((k) => k.classList.contains('row'));
};

test('search waits 400 ms of quiet and then asks once', () => {
  const p = page(); p.send(state());
  search(p, 'wid'); p.advance(399);
  assert.strictEqual(searches(p).length, 0);
  search(p, 'widg'); p.advance(399);   // typing again resets the pause
  assert.strictEqual(searches(p).length, 0);
  p.advance(1);
  assert.deepStrictEqual(searches(p), [{ type: 'search', id: 1, query: 'widg' }]);
  p.advance(5000);
  assert.strictEqual(searches(p).length, 1);
  search(p, 'widget'); p.advance(400);
  assert.deepStrictEqual(searches(p).map((m) => m.id), [1, 2]);
});

test('under 3 characters sends nothing and clears the results', () => {
  const p = page(); p.send(state());
  search(p, 'ab'); p.advance(1000);
  assert.strictEqual(searches(p).length, 0);
  search(p, 'widget'); p.advance(400); results(p, searches(p)[0].id, [item('OTH-7', 'Widget thing')]);
  assert.ok(p.d.querySelector('.tree').textContent.includes('Jira results'));
  search(p, ' w '); p.advance(1000);
  assert.strictEqual(p.d.querySelector('.tree').textContent.includes('Jira results'), false);
  assert.strictEqual(searches(p).length, 1);
  search(p, 'widget'); p.advance(400); search(p, 'wi'); p.advance(1000);   // pending ask is cancelled
  assert.strictEqual(searches(p).length, 2);
});

test('results show under a heading as flat rows, text only, minus keys already in the tree', () => {
  const p = page(); p.send(state({ mode: 'all', columns: ['key', 'summary', 'assignee', 'status'] }));
  search(p, 'widget'); p.advance(400);
  results(p, 1, [item('DEMO-2', 'Build the widget'), item('OTH-7', '<img src=x onerror=alert(1)><b>hi</b>', { mine: true }), item('OTH-8', 'Plain', { who: '-', status: null })]);
  assert.strictEqual(p.d.querySelector('.tree .section').textContent, 'Jira results');
  const rs = jiraRows(p);
  assert.deepStrictEqual(rs.map((r) => r.dataset.key), ['OTH-7', 'OTH-8'], 'DEMO-2 is already in the list');
  assert.strictEqual(rs[0].querySelector('.col-summary').textContent, '<img src=x onerror=alert(1)><b>hi</b>');
  assert.strictEqual(p.d.querySelector('.tree img'), null);
  assert.strictEqual(p.d.querySelector('.tree b'), null);
  assert.ok(rs[0].classList.contains('mine') && rs[1].classList.contains('other'));
  assert.strictEqual(rs[0].querySelector('.col-assignee').textContent, 'me');
  assert.strictEqual(rs[0].querySelector('.col-status').textContent, 'In Progress');
  assert.strictEqual(rs[1].querySelector('.col-assignee').textContent, '-');
  assert.strictEqual(rs[1].querySelector('.col-status').textContent, '', 'no status: the cell stays empty');
});

test('a Jira result opens its ticket wherever it is clicked: nothing in its row goes into the tree', () => {
  const p = page(); p.send(state({ mode: 'all', columns: ['key', 'summary'] }));
  search(p, 'widget'); p.advance(400); results(p, 1, [item('OTH-7', 'Widget thing')]);
  const [r] = jiraRows(p), n = p.posted.length;
  r.firstElementChild.click();
  assert.deepStrictEqual(p.posted.slice(n), [{ type: 'open', key: 'OTH-7' }]);
  assert.strictEqual(p.d.querySelector('input.search').value, 'widget', 'the search stays');
});

test('an answer to an older request is ignored', () => {
  const p = page(); p.send(state());
  search(p, 'widget'); p.advance(400);
  search(p, 'widgets'); p.advance(400);
  results(p, 1, [item('OTH-1', 'Old')]);
  assert.strictEqual(jiraRows(p).length, 0);
  results(p, 2, [item('OTH-2', 'New')]);
  assert.deepStrictEqual(jiraRows(p).map((r) => r.dataset.key), ['OTH-2']);
  search(p, 'x'); results(p, 2, [item('OTH-3', 'Late')]);   // cleared: a late answer must not come back
  assert.strictEqual(jiraRows(p).length, 0);
});

test('a failed search shows one quiet line', () => {
  const p = page(); p.send(state());
  search(p, 'widget'); p.advance(400);
  p.send({ type: 'searchResults', id: 1, query: 'widget', error: 'Jira search failed' });
  assert.strictEqual(p.d.querySelector('.tree .empty:last-child').textContent, 'Jira search failed');
  assert.strictEqual(p.d.querySelector('.error').hidden, true);
});

test('clicking a Jira result opens it', () => {
  const p = page(); p.send(state());
  search(p, 'widget'); p.advance(400); results(p, 1, [item('OTH-7', 'Widget thing')]);
  p.d.querySelector('.row[data-key="OTH-7"] .col-summary').click();
  assert.deepStrictEqual(p.posted.pop(), { type: 'open', key: 'OTH-7' });
});

test('columns: one span per column in the given order, "-" for empties, textContent only', () => {
  const p = page();
  const n = node('DEMO-2', '<b>x</b>', { who: '-', status: 'To Do', type: 'Task', priority: null, due: '2027-03-31', labels: ['a', 'b'], estimate: null, mine: true });
  p.send(state({ mode: 'all', columns: ['estimate', 'key', 'summary', 'due', 'labels', 'priority', 'status', 'assignee', 'type'], groups: [{ id: 'g', title: 'T', nodes: [n] }] }));
  const row = p.d.querySelector('.row[data-key="DEMO-2"]');
  const cells = [...row.children].filter((c) => /^col-/.test(c.className));
  assert.deepStrictEqual(cells.map((c) => c.className), ['col-estimate', 'col-key owner-none', 'col-summary', 'col-due', 'col-labels', 'col-priority', 'col-status', 'col-assignee me', 'col-type']);
  assert.deepStrictEqual(cells.map((c) => c.textContent), ['-', 'DEMO-2', '<b>x</b>', '2027-03-31', 'a, b', '-', '', 'me', 'Task']);
  assert.strictEqual(row.querySelector('b'), null);
  assert.ok(row.classList.contains('mine'));
});

test('columns: a narrower list renders only those cells; search rows use the same columns', () => {
  const p = page(); p.send(state({ mode: 'all', columns: ['key', 'summary', 'priority'] }));
  const first = p.d.querySelector('.tree .row');
  // the first row is an epic: its key is the chip that goes in
  assert.deepStrictEqual([...first.children].filter((c) => /^col-/.test(c.className)).map((c) => c.className), ['col-key owner-none drill', 'col-summary', 'col-priority']);
  search(p, 'widget'); p.advance(400);
  results(p, 1, [item('OTH-7', 'Plain', { priority: 'High', type: 'Bug', labels: [], estimate: '1d' })]);
  const [r] = jiraRows(p);
  assert.deepStrictEqual([...r.children].filter((c) => /^col-/.test(c.className)).map((c) => c.textContent), ['OTH-7', 'Plain', 'High']);
});

test('columns: a state without columns uses the default three, no assignee', () => {
  const p = page(); p.send(state());
  const first = p.d.querySelector('.tree .row');
  assert.deepStrictEqual([...first.children].filter((c) => /^col-/.test(c.className)).map((c) => c.className.replace(/ owner-\w+/, '')), ['col-key drill', 'col-summary', 'col-status']);
});

test('period picker: sprint choices, a picker note, and the aria label follows the mode', () => {
  const p = page();
  p.send(state({ periodKind: 'sprint', quarters: [{ id: '7', label: 'Sprint 7' }, { id: 'any', label: 'Any sprint' }], quarter: '7' }));
  const sel = p.d.querySelector('select.quarter');
  assert.deepStrictEqual([...sel.options].map((o) => o.textContent), ['Sprint 7', 'Any sprint']);
  assert.strictEqual(sel.value, '7'); assert.strictEqual(sel.getAttribute('aria-label'), 'Sprint');
  const pn = p.d.querySelector('.period-note');
  assert.strictEqual(pn.hidden, true);
  p.send(state({ periodNote: 'Sprints not available with this sign-in' }));
  assert.strictEqual(pn.hidden, false); assert.strictEqual(pn.textContent, 'Sprints not available with this sign-in');
  assert.strictEqual(sel.getAttribute('aria-label'), 'Quarter');
  p.send(state({ periodKind: 'fixVersion' }));
  assert.strictEqual(sel.getAttribute('aria-label'), 'Fix version');
});

test('period picker: the current sprints come after the quarters under a heading of their own, and one can be picked', () => {
  const p = page(), sel = p.d.querySelector('select.quarter');
  const quarters = state().quarters, s = (id) => ({ id, label: 'Sprint ' + id, sprint: true });
  // the picker as it reads: each option, a heading's own under it
  const shape = () => [...sel.children].map((c) => (c.tagName === 'OPTGROUP' ? { [c.label]: [...c.children].map((o) => o.textContent) } : c.textContent));
  p.send(state({ periodKind: 'quarter', quarters: [...quarters, s('42')] }));
  assert.deepStrictEqual(shape(), ['Q1 FY27', 'Any quarter', { 'Current sprint': ['Sprint 42'] }]);
  assert.strictEqual(sel.value, 'FY2027Q1'); assert.strictEqual(sel.getAttribute('aria-label'), 'Quarter or sprint');
  sel.value = '42'; sel.dispatchEvent(new p.w.Event('change'));
  assert.deepStrictEqual(p.posted.slice(1), [{ type: 'setPeriod', id: '42' }]);
  p.send(state({ periodKind: 'quarter', quarters: [...quarters, s('42'), s('43')], quarter: '43' }));
  assert.deepStrictEqual(shape(), ['Q1 FY27', 'Any quarter', { 'Current sprints': ['Sprint 42', 'Sprint 43'] }]);
  assert.strictEqual(sel.value, '43');
  p.send(state({ periodKind: 'quarter' }));
  assert.deepStrictEqual(shape(), ['Q1 FY27', 'Any quarter'], 'no sprint, no heading'); assert.strictEqual(sel.getAttribute('aria-label'), 'Quarter');
});

test('nothing of mine where others have tickets: the list says so, and Show all goes to All', () => {
  const p = page(), empty = () => p.d.querySelector('.tree .empty');
  p.send(state({ groups: [], others: true }));
  assert.strictEqual(empty().textContent, 'Nothing of yours here. Show all');
  const b = empty().querySelector('button'); assert.strictEqual(b.textContent, 'Show all'); assert.strictEqual(b.type, 'button');
  b.click();
  assert.deepStrictEqual(p.posted.slice(1), [{ type: 'setMode', mode: 'all' }]);
  empty().click(); assert.strictEqual(p.posted.length, 2, 'the words do nothing');
  search(p, 'zz'); assert.strictEqual(empty().textContent, 'No matches', 'a search says what it found');
  search(p, ''); p.send(state({ groups: [], others: false }));
  assert.strictEqual(empty().textContent, 'Nothing here'); assert.strictEqual(empty().querySelector('button'), null);
});

test('a lone "No epic" group still shows its heading', () => {
  const p = page();
  p.send(state({ groups: [{ id: 'noepic', title: 'No epic', nodes: [node('DEMO-9', 'Loose task', { mine: true })] }] }));
  assert.deepStrictEqual([...p.d.querySelectorAll('.tree .section')].map((e) => e.textContent), ['No epic']);
  p.send(state({ groups: [{ id: 'mine', title: null, nodes: [node('DEMO-1', 'Epic', { kind: 'epic', mine: true })] }, { id: 'noepic', title: 'No epic', nodes: [node('DEMO-9', 'Loose', { mine: true })] }] }));
  assert.deepStrictEqual([...p.d.querySelectorAll('.tree .section')].map((e) => e.textContent), ['No epic']);
});

test('loading shows "Loading…" instead of "Nothing here"', () => {
  const p = page();
  p.send(state({ groups: [], loading: true }));
  assert.deepStrictEqual([...p.d.querySelectorAll('.tree .empty')].map((e) => e.textContent), ['Loading…']);
  p.send(state({ groups: [], loading: false }));
  assert.deepStrictEqual([...p.d.querySelectorAll('.tree .empty')].map((e) => e.textContent), ['Nothing here']);
});

test('treeLoading shows "Loading tickets…" until a load completes; "Nothing here" only after one found nothing', () => {
  const p = page();
  const empties = () => [...p.d.querySelectorAll('.tree .empty')].map((e) => e.textContent);
  p.send(state({ groups: [], treeLoading: true }));
  assert.deepStrictEqual(empties(), ['Loading tickets…']);
  p.send(state({ groups: [], treeLoading: true, loading: true }));
  assert.deepStrictEqual(empties(), ['Loading…'], 'one loading line, not two');
  p.send(state({ groups: [], treeLoading: false, loading: false }));
  assert.deepStrictEqual(empties(), ['Nothing here']);
  p.send(state({ treeLoading: true }));
  assert.deepStrictEqual(keys(p).length > 0 && empties(), [], 'groups on screen: no loading line');
});

// ---- the project picker
const many = (n) => Array.from({ length: n }, (_, i) => ({ key: 'P' + String(i).padStart(3, '0'), name: 'Proj ' + i }));
const box = (p) => p.d.querySelector('input.project');
const list = (p) => p.d.querySelector('.project-list');
const opts = (p) => [...p.d.querySelectorAll('.project-list [role=option]')].map((o) => o.dataset.key);
const typeIn = (p, text) => { const i = box(p); i.focus(); i.value = text; i.dispatchEvent(new p.w.Event('input', { bubbles: true })); };
const keydown = (p, key) => box(p).dispatchEvent(new p.w.KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }));
const projs = [{ key: 'ALPHA', name: 'Zed team' }, { key: 'BETA', name: 'Alpha works' }, { key: 'GAMMA', name: 'Gamma' }, { key: 'AL2', name: 'Other' }];

test('picker: combobox/listbox roles and current label', () => {
  const p = page(); p.send(state({ projects: projs, project: 'GAMMA' }));
  assert.strictEqual(box(p).getAttribute('role'), 'combobox'); assert.strictEqual(box(p).getAttribute('aria-expanded'), 'false');
  assert.strictEqual(box(p).getAttribute('aria-controls'), list(p).id); assert.strictEqual(list(p).getAttribute('role'), 'listbox');
  assert.strictEqual(box(p).value, 'GAMMA — Gamma');
  box(p).focus(); assert.strictEqual(box(p).getAttribute('aria-expanded'), 'true');
});

test('picker: key prefix before name match, case-insensitive, trimmed', () => {
  const p = page(); p.send(state({ projects: projs }));
  typeIn(p, '  al ');
  assert.deepStrictEqual(opts(p), ['AL2', 'ALPHA', 'BETA']);
  typeIn(p, 'GAM'); assert.deepStrictEqual(opts(p), ['GAMMA']);
});

test('picker: empty shows Recent (existing keys, in order) then others by key', () => {
  const p = page(); p.send(state({ projects: projs, recentProjects: ['GAMMA', 'GONE', 'BETA'] }));
  box(p).focus();
  assert.deepStrictEqual(opts(p), ['GAMMA', 'BETA', 'AL2', 'ALPHA']);
  assert.strictEqual(list(p).querySelector('.section').textContent, 'Recent');
});

test('picker: 50-row cap with a narrow line', () => {
  const p = page(); p.send(state({ projects: many(60) }));
  box(p).focus();
  assert.strictEqual(opts(p).length, 50);
  assert.ok(/narrow/i.test(list(p).querySelector('.more').textContent));
  typeIn(p, 'P05'); assert.strictEqual(list(p).querySelector('.more'), null);
});

test('picker: arrows and Enter post setProject once', () => {
  const p = page(); p.send(state({ projects: projs }));
  box(p).focus(); keydown(p, 'ArrowDown'); keydown(p, 'ArrowDown'); keydown(p, 'ArrowUp'); keydown(p, 'ArrowDown');
  assert.strictEqual(p.d.querySelector('.option.active').dataset.key, 'BETA');
  assert.strictEqual(p.d.querySelector('.option.active').getAttribute('aria-selected'), 'true');
  keydown(p, 'Enter'); box(p).dispatchEvent(new p.w.Event('blur'));
  assert.deepStrictEqual(p.posted.filter((m) => m.type === 'setProject'), [{ type: 'setProject', key: 'BETA' }]);
  assert.strictEqual(list(p).hidden, true);
});

test('picker: click posts', () => {
  const p = page(); p.send(state({ projects: projs }));
  box(p).focus(); p.d.querySelector('.option[data-key="GAMMA"]').click();
  assert.deepStrictEqual(p.posted.filter((m) => m.type === 'setProject'), [{ type: 'setProject', key: 'GAMMA' }]);
});

test('picker: Escape and blur restore the text and post nothing', () => {
  const p = page(); p.send(state({ projects: projs, project: 'GAMMA' }));
  typeIn(p, 'zzz'); keydown(p, 'Escape');
  assert.strictEqual(box(p).value, 'GAMMA — Gamma'); assert.strictEqual(list(p).hidden, true);
  typeIn(p, 'AL'); box(p).dispatchEvent(new p.w.Event('blur'));
  assert.strictEqual(box(p).value, 'GAMMA — Gamma'); assert.strictEqual(list(p).hidden, true);
  assert.deepStrictEqual(p.posted.filter((m) => m.type === 'setProject'), []);
});

test('picker: a state update while typing keeps the typed text and the open list', () => {
  const p = page(); p.send(state({ projects: projs }));
  typeIn(p, 'gam');
  p.send(state({ projects: [...projs, { key: 'GAM2', name: 'More' }] }));
  assert.strictEqual(box(p).value, 'gam'); assert.strictEqual(list(p).hidden, false);
  assert.deepStrictEqual(opts(p), ['GAM2', 'GAMMA']);
});

test('picker: names render as text only', () => {
  const p = page(); p.send(state({ projects: [{ key: 'XSS', name: '<img src=x onerror=1>' }] }));
  box(p).focus();
  assert.strictEqual(list(p).querySelector('img'), null);
  assert.strictEqual(list(p).querySelector('.option').textContent, 'XSS — <img src=x onerror=1>');
});

test('picker: key-prefix matches come before name matches even when the name match sorts first by key', () => {
  const p = page(); p.send(state({ projects: [{ key: 'AAA', name: 'Balloon' }, { key: 'BAL', name: 'x' }] }));
  typeIn(p, 'bal');
  assert.deepStrictEqual(opts(p), ['BAL', 'AAA']);
});

test('picker: ArrowDown on a closed list reopens it on row 1 without moving', () => {
  const p = page(); p.send(state({ projects: projs }));
  box(p).focus(); keydown(p, 'Escape'); assert.strictEqual(list(p).hidden, true);
  keydown(p, 'ArrowDown');
  assert.strictEqual(list(p).hidden, false);
  assert.strictEqual(p.d.querySelector('.option.active').dataset.key, 'AL2');
});

test('picker: info lines inside the listbox are presentation', () => {
  const p = page(); p.send(state({ projects: many(60) }));
  box(p).focus();
  assert.strictEqual(list(p).querySelector('.more').getAttribute('role'), 'presentation');
  typeIn(p, 'nomatch-zzz');
  assert.strictEqual(list(p).querySelector('.empty').getAttribute('role'), 'presentation');
});

test('picker: Recent goes away once text is typed; recent is not repeated under All projects; header shows', () => {
  const p = page(); p.send(state({ projects: projs, recentProjects: ['GAMMA'] }));
  box(p).focus();
  const heads = () => [...list(p).querySelectorAll('.section')].map((h) => h.textContent);
  assert.deepStrictEqual(heads(), ['Recent', 'All projects']);
  assert.deepStrictEqual(opts(p).filter((k) => k === 'GAMMA').length, 1);
  typeIn(p, 'a');
  assert.deepStrictEqual(heads(), []);
});

test("assignee cell: 'me' in green when mine, first name otherwise, '-' when unassigned (tree and search rows)", () => {
  const p = page(); p.send(state({ columns: ['key', 'summary', 'assignee', 'status'], groups: [{ id: 'g', title: null, nodes: [
    node('DEMO-7', 'Mine one', { mine: true, who: 'Cy' }), node('DEMO-8', 'Nobody', { who: null })] }] }));
  const cell = (k) => p.d.querySelector(`.row[data-key="${k}"] .col-assignee`);
  assert.strictEqual(cell('DEMO-7').textContent, 'me'); assert.ok(cell('DEMO-7').classList.contains('me'));
  assert.strictEqual(cell('DEMO-8').textContent, '-'); assert.ok(!cell('DEMO-8').classList.contains('me'));
  search(p, 'widget'); p.advance(400);
  results(p, 1, [item('DEMO-20', 'Mine hit', { mine: true }), item('DEMO-21', 'Other hit'), item('DEMO-22', 'Nobody hit', { who: null })]);
  const [a, b, c] = jiraRows(p).map((r) => r.querySelector('.col-assignee'));
  assert.strictEqual(a.textContent, 'me'); assert.ok(a.classList.contains('me'));
  assert.strictEqual(b.textContent, 'Bo'); assert.ok(!b.classList.contains('me'));
  assert.strictEqual(c.textContent, '-');
});

test('the CSS paints .col-assignee.me with --vscode-charts-green', () => {
  assert.ok(/\.col-assignee\.me\s*\{[^}]*var\(--vscode-charts-green\)/.test(CSS));
});

// Sean, 2026-12-24: "do not skip project name in front of ticket number". The chosen project's tickets showed their
// numbers alone, beside other projects' whole keys
test('every ticket shows its whole key, the chosen project\'s too: at the top, under a path and in it, in search and in Jira\'s results', () => {
  const p = page(); p.send(state({ mode: 'all' }));
  const shown = () => rows(p).map((r) => r.querySelector('.col-key').textContent);
  assert.deepStrictEqual(shown(), ['DEMO-1', 'DEMO-5'], 'at the top');
  drill(p, 'DEMO-1', 'DEMO-2');
  assert.deepStrictEqual(shown(), ['DEMO-3'], 'under a path');
  assert.strictEqual(crumbText(p), 'All › DEMO-1 › DEMO-2 Build the widget', 'in the path');
  search(p, 'widget'); p.advance(400);
  results(p, 1, [node('OTH-77', 'Elsewhere'), node('DEMO-90', 'Same project')]);
  assert.deepStrictEqual(shown(), ['DEMO-2', 'OTH-77', 'DEMO-90'], 'a match in the tree, then Jira\'s');
  assert.strictEqual(p.d.querySelector('.row[data-key="DEMO-2"] .path').textContent, 'DEMO-1', 'a match\'s path');
});

test('every row has a multi-line tooltip; optional lines only when set', () => {
  const p = page();
  p.send(state({ groups: [{ id: 'g', title: null, nodes: [
    node('DEMO-2', 'Build the widget', { type: 'Task', assignee: 'Ann Example', statusName: 'In Progress', owner: 'me' }),
    node('DEMO-8', '<b>Full</b>', { type: 'Bug', assignee: null, statusName: 'To Do', owner: 'none', priority: 'High', due: '2027-03-31', estimate: '2d 4h', labels: ['a', 'b'] })] }] }));
  assert.strictEqual(p.d.querySelector('.row[data-key="DEMO-2"]').getAttribute('title'),
    'DEMO-2 · Task\nBuild the widget\nAssignee: Ann Example\nStatus: In Progress');
  assert.strictEqual(p.d.querySelector('.row[data-key="DEMO-8"]').getAttribute('title'),
    'DEMO-8 · Bug\n<b>Full</b>\nAssignee: Unassigned\nStatus: To Do\nPriority: High\nDue: 2027-03-31\nEstimate: 2d 4h\nLabels: a, b');
  search(p, 'widget'); p.advance(400);
  results(p, 1, [item('OTH-77', 'Elsewhere', { type: 'Task', assignee: 'Bo Sample', statusName: 'To Do', owner: 'other', labels: [] })]);
  assert.strictEqual(jiraRows(p)[0].getAttribute('title'), 'OTH-77 · Task\nElsewhere\nAssignee: Bo Sample\nStatus: To Do');
});

test('the key cell carries owner-me / owner-other / owner-none, in the tree and in Jira results', () => {
  const p = page();
  p.send(state({ groups: [{ id: 'g', title: null, nodes: [node('DEMO-2', 'a', { owner: 'me' }), node('DEMO-3', 'b', { owner: 'other' }), node('DEMO-4', 'c', { owner: 'none' })] }] }));
  const cls = (k) => p.d.querySelector(`.row[data-key="${k}"] .col-key`).className;
  assert.strictEqual(cls('DEMO-2'), 'col-key owner-me'); assert.strictEqual(cls('DEMO-3'), 'col-key owner-other'); assert.strictEqual(cls('DEMO-4'), 'col-key owner-none');
  search(p, 'widget'); p.advance(400);
  results(p, 1, [item('OTH-7', 'x', { owner: 'none' })]);
  assert.ok(jiraRows(p)[0].querySelector('.col-key').classList.contains('owner-none'));
});

test('css colors the key by owner: mine green, someone else\'s purple, unassigned left plain', () => {
  for (const [o, c] of [['me', 'green'], ['other', 'purple']])
    assert.match(CSS, new RegExp(`\\.row \\.col-key\\.owner-${o}\\s*\\{[^}]*color:\\s*var\\(--vscode-charts-${c}\\)`));
  assert.doesNotMatch(CSS, /\.col-key\.owner-none/, 'no rule: an unassigned key keeps the row\'s colour');
});

// Sean, 2026-12-23: "no grey out for subjects": the titles of tickets someone else had, or nobody, were grey. The
// colours each part of a row gets from the whole style sheet.
test('with the style sheet, a ticket\'s title is in the text\'s own colour whoever has it; the key says whose it is, and the status is grey', () => {
  const p = page(), sheet = p.d.createElement('style'); sheet.textContent = CSS; p.d.head.append(sheet);
  const style = (r, c) => p.w.getComputedStyle(r.querySelector('.col-' + c)), colour = (r, c) => style(r, c).color.toLowerCase();
  const look = (r) => ['summary', 'key', 'status'].map((c) => colour(r, c).replace(/^var\(--vscode-(.*)\)$/, '$1'));
  const own = { status: 'In Progress' };
  p.send(state({ groups: [{ id: 'g', title: null, nodes: [node('DEMO-1', 'His', { ...own, mine: true, owner: 'me' }), node('DEMO-2', 'Bo\'s', { ...own, owner: 'other' }),
    node('DEMO-3', 'Nobody\'s', { ...own, owner: 'none' }), node('DEMO-4', 'Finished', { owner: 'other', status: 'Done', done: true })] }] }));
  assert.deepStrictEqual(rows(p).map(look), [['foreground', 'charts-green', 'descriptionforeground'], ['foreground', 'charts-purple', 'descriptionforeground'],
    ['foreground', 'foreground', 'descriptionforeground'], ['foreground', 'charts-purple', 'descriptionforeground']]);
  // a done one is still crossed out and faded, and no other is
  assert.deepStrictEqual(rows(p).map((r) => [style(r, 'summary').textDecoration, Number(style(r, 'summary').opacity || 1)]), [['', 1], ['', 1], ['', 1], ['line-through', 0.6]]);
  search(p, 'widget'); p.advance(400);
  results(p, 1, [item('OTH-7', 'Bo\'s, elsewhere', { ...own, owner: 'other' })]);
  assert.deepStrictEqual(look(jiraRows(p)[0]), ['foreground', 'charts-purple', 'descriptionforeground'], 'Jira\'s results too');
  p.send(fstate({ filed: fopen([fitem('OTH-8', own)]) }));
  assert.deepStrictEqual(look(flist(p, 'filed').firstElementChild), ['foreground', 'charts-purple', 'descriptionforeground'], 'and a folder\'s');
});

// Sean, 2026-12-21, quoted in note 410 ("A chip for each step, and › before a key that goes in"): "[the keys] and
// so forth, can we do background if one can drill down? then, get rid of > at the end of each line. maybe having >
// before each ticket number will be more intuitive??" (before, since 2026-12-16, the › was at the row's end)
test('a key with tickets under it is a chip that goes in; the rest of its row opens the ticket, as a plain key does', () => {
  const p = page(); p.send(state({ mode: 'all', columns: ['key', 'summary', 'status'] }));
  const key = (k) => p.d.querySelector(`.row[data-key="${k}"] .col-key`);
  for (const k of ['DEMO-1', 'DEMO-5']) assert.ok(key(k).classList.contains('drill'), `${k}: its key is the chip`);
  const n = p.posted.length;
  key('DEMO-1').click();
  assert.deepStrictEqual(keys(p), ['DEMO-2', 'DEMO-4'], 'the chip goes in');
  assert.strictEqual(p.posted.length, n, 'and opens nothing');
  assert.ok(key('DEMO-2').classList.contains('drill'), 'a task with sub-tasks: a chip');
  assert.ok(!key('DEMO-4').classList.contains('drill'), 'none under it: a plain key');
  key('DEMO-4').click();
  p.d.querySelector('.row[data-key="DEMO-2"] .col-summary').click();
  assert.deepStrictEqual(p.posted.slice(n), [{ type: 'open', key: 'DEMO-4' }, { type: 'open', key: 'DEMO-2' }]);
  assert.deepStrictEqual(keys(p), ['DEMO-2', 'DEMO-4'], 'neither went anywhere');
});

test('nothing follows a row\'s columns: no › at its end, at the top, under a path or in search', () => {
  const p = page(); p.send(state({ mode: 'all', columns: ['key', 'summary', 'status'] }));
  const last = () => rows(p).map((r) => { const c = cellsOf(r); assert.ok(r.lastElementChild === c.at(-1) || r.lastElementChild === c.at(-1).parentNode); return c.at(-1).className; });
  assert.deepStrictEqual(last(), ['col-status', 'col-status']);
  drill(p, 'DEMO-1');
  assert.deepStrictEqual(last(), ['col-status', 'col-status']);
  search(p, 'i');
  assert.deepStrictEqual(last(), ['col-status', 'col-status', 'col-status', 'col-status', 'col-status']);
});

// a list's keys line up, as VS Code's file list leaves a file's arrow space empty
test('on a list with a chip, a plain key keeps room for its › so the keys line up; on a list without, none', () => {
  const g = [{ id: 'u', title: 'Unclaimed', nodes: [node('DEMO-8', 'Loose end')] },
    { id: 'c', title: 'Claimed', nodes: [node('DEMO-1', 'Alpha epic', { kind: 'epic', children: [
      node('DEMO-4', 'Paint it'), node('DEMO-2', 'Build the widget', { children: [node('DEMO-3', 'Wire the flange')] })] })] }];
  const p = page(); p.send(state({ mode: 'all', groups: g }));
  const is = (k, c) => p.d.querySelector(`.row[data-key="${k}"] .col-key`).classList.contains(c);
  assert.ok(is('DEMO-8', 'room'), 'at the top: the chip is in the next group, the room is kept in this one');
  assert.ok(is('DEMO-1', 'drill') && !is('DEMO-1', 'room'), 'a chip keeps no room of its own');
  drill(p, 'DEMO-1');
  assert.ok(is('DEMO-4', 'room'), 'the first row plain, a later one a chip');
  assert.ok(is('DEMO-2', 'drill') && !is('DEMO-2', 'room'));
  drill(p, 'DEMO-2');
  assert.ok(!is('DEMO-3', 'room') && !is('DEMO-3', 'drill'), 'no chip on the list: no room');
  search(p, 'e');
  assert.deepStrictEqual(keys(p), ['DEMO-8', 'DEMO-1', 'DEMO-4', 'DEMO-2', 'DEMO-3']);
  assert.strictEqual(p.d.querySelector('.tree .room'), null, 'search rows follow their paths: no room');
  assert.ok(is('DEMO-1', 'drill'), 'though a match there has a chip');
});

test('with the key column off, the chip is a › of its own at the row\'s start, and a plain row keeps its room', () => {
  const p = page(); p.send(state({ mode: 'all', columns: ['summary', 'status'] }));
  const first = (k) => p.d.querySelector(`.row[data-key="${k}"]`).firstElementChild;
  assert.ok(first('DEMO-1').classList.contains('drill'));
  drill(p, 'DEMO-1');
  assert.deepStrictEqual(keys(p), ['DEMO-2', 'DEMO-4']);
  assert.ok(first('DEMO-2').classList.contains('drill'));
  assert.strictEqual(first('DEMO-2').dataset.toggle, 'DEMO-1,DEMO-2');
  assert.strictEqual(first('DEMO-2').title, 'Show the tickets under DEMO-2');
  assert.ok(first('DEMO-4').classList.contains('room') && !first('DEMO-4').classList.contains('drill'), 'a plain row: the room only');
  assert.strictEqual(first('DEMO-4').textContent, '');
  assert.strictEqual(first('DEMO-4').nextElementSibling.className, 'col-summary');
  const n = p.posted.length;
  first('DEMO-4').click();
  assert.deepStrictEqual(p.posted.slice(n), [{ type: 'open', key: 'DEMO-4' }], 'the room is the row: it opens the ticket');
  first('DEMO-2').click();
  assert.deepStrictEqual(keys(p), ['DEMO-3']);
  assert.strictEqual(first('DEMO-3').className, 'col-summary', 'no chip on the list: nothing before the title');
  search(p, 'widget');
  const path = first('DEMO-2'), [chip, sum] = cellsOf(path.parentNode);
  assert.strictEqual(path.className, 'path'); assert.ok(chip.classList.contains('drill')); assert.strictEqual(sum.className, 'col-summary');
  assert.strictEqual(path.textContent, 'DEMO-1', 'its › ends the path');
});

// Sean, 2026-12-18, quoted in note 410 ("The path row in blue, the rows under it not indented"): "a reason that we
// want to refactor how tickets are navigated and listed was to use the space the best. but now i see that children
// tickets are still indentated and even the navigate header has space to the left. … maybe we want to use different
// background like blue? then have the children on the same indentation level?"
// This reads the padding each row gets from the whole style sheet. With nothing before a row's key, the keys and the
// path row's first word start at the same place, the sidebar's own 8 px.
test('with the style sheet, the rows start where the path row starts: at the top, under it and in search', () => {
  const p = page(), sheet = p.d.createElement('style'); sheet.textContent = CSS; p.d.head.append(sheet);
  p.send(state({ mode: 'all' }));
  const left = (e) => p.w.getComputedStyle(e).paddingLeft;
  const pads = () => [...new Set(rows(p).map(left))];
  assert.deepStrictEqual(pads(), ['8px'], 'the top level');
  drill(p, 'DEMO-1');
  assert.deepStrictEqual(pads(), ['8px'], 'under the path row: not indented');
  assert.strictEqual(left(crumbs(p)), '8px', 'the path row starts there too');
  assert.ok(rows(p).every((r) => r.firstElementChild.classList.contains('col-key')), 'a row starts with its key');
  search(p, 'i');
  assert.deepStrictEqual(pads(), ['8px'], 'search');
});

test('with the style sheet, the headings and notes in the ticket list start where its rows do', () => {
  const two = [{ id: 'u', title: 'Unclaimed', nodes: [tree()[0].nodes[0]] }, { id: 'c', title: 'Claimed', nodes: [tree()[0].nodes[1]] }];
  const p = page(), sheet = p.d.createElement('style'); sheet.textContent = CSS; p.d.head.append(sheet);
  p.send(state({ mode: 'all', groups: two }));
  const left = (e) => p.w.getComputedStyle(e).paddingLeft;
  assert.deepStrictEqual([...p.d.querySelectorAll('.tree .section')].map(left), ['8px', '8px'], 'the group headings');
  search(p, 'DEMO-99');
  assert.strictEqual(left(p.d.querySelector('.tree .row.open-key')), '8px', 'Open DEMO-99');
  assert.strictEqual(left(p.d.querySelector('.tree .empty')), '8px', 'No matches');
});

// a chip's words, the › drawn before them, and a plain key's, the same › unseen, start where they did, at the sidebar's
// 8 px, as do the path row's; the chips' colour reaches 4 px past them
test('with the style sheet, the words in the path row and in the chips start where a plain row\'s do', () => {
  const p = page(), sheet = p.d.createElement('style'); sheet.textContent = CSS; p.d.head.append(sheet);
  p.send(state({ mode: 'all' })); drill(p, 'DEMO-1');
  const px = (e, prop) => parseFloat(p.w.getComputedStyle(e)[prop]);
  const start = (e) => px(e.parentNode, 'paddingLeft') + px(e, 'marginLeft') + px(e, 'paddingLeft');
  const key = (k) => p.d.querySelector(`.row[data-key="${k}"] .col-key`);
  assert.deepStrictEqual([start(crumbs(p).firstElementChild), start(key('DEMO-2')), start(key('DEMO-4'))], [8, 8, 8]);
  assert.deepStrictEqual([px(crumbs(p).firstElementChild, 'paddingLeft'), px(key('DEMO-2'), 'paddingLeft')], [4, 4]);
});

test('the chip says which tickets it shows; a plain key says nothing of its own', () => {
  const p = page(); p.send(state({ mode: 'all' }));
  const key = (k) => p.d.querySelector(`.row[data-key="${k}"] .col-key`);
  assert.strictEqual(key('DEMO-1').title, 'Show the tickets under DEMO-1');
  drill(p, 'DEMO-1');
  assert.strictEqual(key('DEMO-2').title, 'Show the tickets under DEMO-2');
  assert.strictEqual(key('DEMO-4').title, '', 'a plain key: the row\'s own tooltip shows');
});

const cssRule = (sel) => { const r = CSS.match(new RegExp('^' + sel.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + ' \\{([^}]*)\\}', 'm')); return r ? r[1] : null; };
/** The path row's rules, in the sheet's order. */
const pathRow = () => [...CSS.matchAll(/^(\.crumbs[^{]*)\{([^}]*)\}/gm)].map((r) => ({ sel: r[1].trim(), body: r[2] }));

test('the CSS: a chip is a tint of the buttons\' blue, stronger on hover, its › before its words; a plain key\'s room is that › unseen', () => {
  // VS Code's buttons' blue, the path row's (a theme with none, High Contrast, leaves the › alone to say it)
  const tint = (pct) => new RegExp(`background: color-mix\\(in srgb, var\\(--vscode-button-background, transparent\\) ${pct}%, transparent\\)`);
  assert.match(cssRule('.jira-tree .row .drill'), tint(32));
  assert.match(cssRule('.jira-tree .row .drill'), /cursor: pointer/);
  assert.match(cssRule('.jira-tree .row .drill:hover'), tint(62));
  // one rule draws the › for both, so a plain key's room is a chip's exactly
  const arrow = cssRule('.jira-tree .row .drill::before, .jira-tree .row .room::before');
  assert.match(arrow, /content: '›'/);
  assert.doesNotMatch(arrow, /visibility/);
  assert.match(cssRule('.jira-tree .row .room::before'), /visibility: hidden/);
});

test('the CSS: in the path row All and the keys above are the buttons\' blue, the key you are in their grey, the title neither', () => {
  // the row itself is the sidebar's colour, opaque, so the rows scrolling under it stay hidden; it isn't blue
  const row = cssRule('.crumbs');
  assert.match(row, /background: var\(--vscode-sideBar-background\)/);
  assert.doesNotMatch(row, /button-/, 'the row is not blue');
  assert.match(row, /(?:^|[;\s])color: var\(--vscode-foreground\)/, 'the title in the theme\'s text colour');
  // a chip each, rounded, VS Code's buttons' blue and words' colour (a theme with none, High Contrast, leaves the
  // sidebar's); the key you are in grey, a fifth of the text's colour over the row's (rgb(60, 60, 60) in Dark
  // Modern, whose secondary buttons are see-through), its words in the text's colour, and no pointer
  assert.match(cssRule('.crumbs .crumb, .crumbs .here'), /padding: 1px 4px;[^}]*border-radius: 3px/);
  assert.match(cssRule('.crumbs .crumb'), /background: var\(--vscode-button-background, transparent\)/);
  assert.match(cssRule('.crumbs .crumb'), /(?:^|[;\s])color: var\(--vscode-button-foreground, inherit\)/);
  assert.match(cssRule('.crumbs .here'), /background: color-mix\(in srgb, currentColor 20%, transparent\)/);
  assert.doesNotMatch(cssRule('.crumbs .here'), /(?:^|[;\s])color:/, 'its words in the row\'s text colour');
  assert.match(cssRule('.crumbs .here'), /cursor: default/);
  const pathRules = pathRow();
  assert.deepStrictEqual(pathRules.filter((r) => /--vscode-button-/.test(r.body)).map((r) => r.sel), ['.crumbs .crumb', '.crumbs .crumb:hover'], 'nothing else in the row takes the buttons\' colours');
  // the title: a button, as the chips are, so it takes their pointer and their focus ring; but it has no colour of its
  // own, so its words stay in the row's text colour, and nothing of it is grey until the pointer is on it (below)
  assert.match(cssRule('.crumbs .name'), /flex: 1 1 0;[^}]*min-width: 0;[^}]*display: flex;[^}]*text-align: left/, 'the button takes the room that is left, its words from its start');
  assert.match(cssRule('.crumbs button'), /cursor: pointer/);
  assert.match(cssRule('.crumbs button:focus-visible'), /outline: 1px solid currentColor/);
  const title = pathRules.filter((r) => /\.title|\.name/.test(r.sel));
  assert.deepStrictEqual(title.map((r) => r.sel), ['.crumbs .name', '.crumbs .name:hover', '.crumbs .name:focus-visible', '.crumbs .title']);
  assert.ok(title.every((r) => !/button-|(?:^|[;\s])color:|cursor/.test(r.body)), 'none of its rules colours the title\'s words, or undoes the buttons\' pointer');
  assert.deepStrictEqual(title.filter((r) => /background/.test(r.body)).map((r) => r.sel), ['.crumbs .name:hover'], 'and it has a background only under the pointer');
  // the separators quieter
  assert.doesNotMatch(cssRule('.crumbs .sep'), /opacity/);
  assert.match(cssRule('.crumbs .sep'), /color: color-mix\(in srgb, currentColor 70%, transparent\)/);
  assert.match(cssRule('.crumbs button'), /color: inherit/);
  assert.doesNotMatch(CSS, /^\.crumbs[^{]*\{[^}]*(textLink|descriptionForeground|focusBorder)/m);
});

// Sean, 2026-12-23: "why only the top ticket's subject has underline style of link when other ticket subjects are
// background change when hover over?" (note 410, "The title's hover is a row's")
test('the CSS: under the pointer the title in the path row gets a row\'s background, All and the keys above another blue; nothing there is underlined', () => {
  assert.match(cssRule('.row:hover'), /background: var\(--vscode-list-hoverBackground\)/);
  assert.strictEqual(cssRule('.crumbs .name:hover'), cssRule('.row:hover'), 'the title gets what a row gets, and nothing more');
  // the buttons' hover blue with some of the text's colour in it. By itself it is 3 steps of 255 from the buttons' blue
  // in VS Code's 2026 Dark, which nobody sees, and no step at all in High Contrast
  assert.match(cssRule('.crumbs .crumb:hover'), /^ background: color-mix\(in srgb, var\(--vscode-button-hoverBackground, transparent\) 85%, var\(--vscode-foreground\)\); $/);
  assert.deepStrictEqual(pathRow().map((r) => r.sel).filter((s) => s.includes(':hover')), ['.crumbs .crumb:hover', '.crumbs .name:hover'], 'the key you are in does nothing, so it changes nothing');
  assert.deepStrictEqual(pathRow().filter((r) => /text-decoration/.test(r.body)).map((r) => r.sel), []);
});

// A row's background fills the row to the sidebar's edges, with square corners. The title's fills the line the same
// way, from 4 px before its words, as a chip's colour starts, to the edge. Its margins give back what its padding takes,
// so its words stay where they were, 6 px after the key.
test('with the style sheet, the title\'s background fills the path row to its end, top and bottom, and moves none of its words', () => {
  const p = page(), sheet = p.d.createElement('style'); sheet.textContent = CSS; p.d.head.append(sheet);
  p.send(state({ mode: 'all' })); drill(p, 'DEMO-1');
  const px = (e, prop) => parseFloat(p.w.getComputedStyle(e)[prop]);
  const line = crumbs(p), name = line.querySelector('.name');
  assert.strictEqual(name, inRow(line.lastElementChild).at(-1), 'the title is the last on the line, in the last box');
  for (const side of ['Top', 'Right', 'Bottom']) {
    const pad = px(line, 'padding' + side);
    assert.ok(pad > 0, `the line has room at its ${side}`);
    assert.deepStrictEqual([px(name, 'margin' + side), px(name, 'padding' + side)], [-pad, pad], `over the line's own padding: ${side}`);
  }
  assert.deepStrictEqual([px(name, 'marginLeft'), px(name, 'paddingLeft')], [2, 4]);
  const corners = (e) => p.w.getComputedStyle(e).borderRadius, plain = p.d.body.appendChild(p.d.createElement('button'));
  assert.deepStrictEqual([corners(plain), parseFloat(corners(name))], ['2px', 0], 'square, where the page\'s other buttons are rounded');
  // a ring outside a button that reaches the sidebar's edge would be cut off there
  assert.match(cssRule('.crumbs .name:focus-visible'), /outline-offset: -1px/);
});

// Whole keys are long (Sean, 2026-12-24): two of them and a title can be too much for one line of a sidebar of the
// usual width, and in a narrower one the title, which opens the ticket you are in, had no room at all. jsdom lays
// nothing out, so these two read what a browser goes by.
test('with the style sheet, the key you are in and its title are one box, which goes to a second line whole when it doesn\'t fit', () => {
  const p = page(), sheet = p.d.createElement('style'); sheet.textContent = CSS; p.d.head.append(sheet);
  p.send(state({ mode: 'all' })); drill(p, 'DEMO-1', 'DEMO-2');
  const css = (e, prop) => p.w.getComputedStyle(e)[prop], px = (e, prop) => parseFloat(css(e, prop)) || 0;
  const line = crumbs(p), box = line.lastElementChild, [here, name] = box.children;
  assert.deepStrictEqual([box.className, here.className, name.className, inRow(box).length], ['ticket', 'here', 'name', 2]);
  assert.strictEqual(line.querySelectorAll('.ticket').length, 1, 'the keys above it are chips on the line itself');
  assert.strictEqual(css(line, 'flexWrap'), 'wrap');
  assert.deepStrictEqual(['display', 'flexGrow', 'flexShrink', 'flexBasis', 'minWidth', 'alignItems'].map((k) => css(box, k)), ['flex', '1', '1', '170px', '0px', 'baseline']);
  // whatever starts a line has its words where the keys below have theirs, at the sidebar's 8 px
  const chips = [...line.querySelectorAll('.crumb')];
  assert.deepStrictEqual(chips.map((c) => px(line, 'paddingLeft') + px(c, 'marginLeft') + px(c, 'paddingLeft')), [8, 8]);
  assert.strictEqual(px(line, 'paddingLeft') + px(box, 'marginLeft') + px(here, 'marginLeft') + px(here, 'paddingLeft'), 8);
  // and on one line a › stands 4 px from the chip on either side of it, as it did
  assert.deepStrictEqual([...line.querySelectorAll('.sep')].map((e) => [px(e, 'marginLeft'), px(e, 'marginRight') + px(e.nextElementSibling, 'marginLeft')]), [[4, 4], [4, 4]]);
  // the title's background reaches up over the line's padding: on a second line it fills the gap, and covers no chip
  assert.match(cssRule('.crumbs'), new RegExp(`row-gap: ${-px(name, 'marginTop')}px;`));
});

test('with the style sheet, a match\'s own cells are one box after its path, which goes under the path whole when it doesn\'t fit', () => {
  const p = page(), sheet = p.d.createElement('style'); sheet.textContent = CSS; p.d.head.append(sheet);
  p.send(state({ mode: 'all', columns: ['key', 'summary', 'status'] })); search(p, 'i');
  const css = (e, prop) => p.w.getComputedStyle(e)[prop], px = (e, prop) => parseFloat(css(e, prop)) || 0;
  const names = (e) => inRow(e).map((c) => c.className.split(' ')[0]), cells = ['col-key', 'col-summary', 'col-status'];
  assert.deepStrictEqual(rows(p).map((r) => [r.dataset.key, names(r)]), [['DEMO-1', cells], ['DEMO-2', ['path', 'ticket']], ['DEMO-3', ['path', 'ticket']], ['DEMO-4', ['path', 'ticket']], ['DEMO-5', cells]]);
  const [plain, found] = rows(p), [way, box] = found.children;
  assert.deepStrictEqual(names(box), cells);
  assert.deepStrictEqual(rows(p).map((r) => css(r, 'flexWrap') === 'wrap'), [false, true, true, true, false], 'only a row with a path can take two lines');
  assert.deepStrictEqual(['display', 'flexGrow', 'flexShrink', 'flexBasis', 'minWidth', 'alignItems'].map((k) => css(box, k)), ['flex', '1', '1', '240px', '0px', 'baseline']);
  const gap = (sel) => /(?:^|;) gap: ([^;]+);/.exec(cssRule(sel))[1];
  assert.strictEqual(gap('.row .ticket'), gap('.row'), 'its cells are as far apart as any row\'s');
  // a path wider than the whole sidebar is cut short, instead of pushing the row past its edge
  assert.deepStrictEqual(['flexGrow', 'flexShrink', 'minWidth', 'overflow', 'textOverflow', 'whiteSpace'].map((k) => css(way, k)), ['0', '1', '0px', 'hidden', 'ellipsis', 'nowrap']);
  const key = box.firstElementChild;
  assert.strictEqual(css(way, 'fontSize'), css(key, 'fontSize'), 'its keys are the size of the ticket\'s own');
  assert.deepStrictEqual([px(found, 'paddingLeft') + px(way, 'marginLeft') + px(way, 'paddingLeft'), px(found, 'paddingLeft') + px(box, 'marginLeft') + px(key, 'marginLeft') + px(key, 'paddingLeft')], [8, 8], 'both lines start at the sidebar\'s 8 px');
  // a path is nearer to its own ticket than to the row above it; where the two share a line, the row is as high as any
  assert.match(cssRule('.row.with-path'), /row-gap: 0;/);
  assert.ok(px(box, 'marginTop') < 0);
  assert.deepStrictEqual([px(found, 'paddingTop') + px(box, 'marginTop'), px(found, 'paddingBottom')], [px(plain, 'paddingTop'), px(plain, 'paddingBottom')]);
  drill(p, 'DEMO-2');
  assert.deepStrictEqual(rows(p).map(names), [cells], 'under the path row a row has neither');
});

test('the CSS: the path row stays at the top of the list as it scrolls, its title cut short; a path reads quieter', () => {
  assert.match(CSS, /\.crumbs \{[^}]*position: sticky;[^}]*top: 0;[^}]*background: [^;]*var\(--vscode-sideBar-background\)/);
  assert.match(CSS, /\.crumbs \.title \{[^}]*text-overflow: ellipsis/);
  assert.match(CSS, /\.row \.path \{[^}]*color: var\(--vscode-descriptionForeground\)/);
});

// shared title labels
const labelTree = (nodes) => [{ id: 'g', title: 'Epics', nodes }];
const sumOf = (p, key) => p.d.querySelector('.row[data-key="' + key + '"] .col-summary').textContent;
const labelPage = (nodes) => { const p = page(); p.send(state({ columns: ['key', 'summary'], groups: labelTree(nodes) })); return p; };

test('a child whose title starts with the parent label shows the rest; tooltip keeps the full title', () => {
  const p = labelPage([node('DEMO-1', 'Acme Portal: GA', { kind: 'epic', children: [node('DEMO-2', 'Acme Portal: threat model', { mine: true })] })]);
  assert.strictEqual(sumOf(p, 'DEMO-1'), 'Acme Portal: GA');
  drill(p, 'DEMO-1');
  assert.strictEqual(sumOf(p, 'DEMO-2'), 'threat model');
  assert.ok(p.d.querySelector('.row[data-key="DEMO-2"]').getAttribute('title').includes('Acme Portal: threat model'));
});

test('label match is case-insensitive and ignores whitespace after the colon', () => {
  const p = labelPage([node('DEMO-1', 'Acme Portal:  GA', { kind: 'epic', children: [node('DEMO-2', 'ACME portal:threat model', { mine: true })] })]);
  drill(p, 'DEMO-1');
  assert.strictEqual(sumOf(p, 'DEMO-2'), 'threat model');
});

test('a non-matching label is untouched', () => {
  const p = labelPage([node('DEMO-1', 'Acme Portal: GA', { kind: 'epic', children: [node('DEMO-2', 'Other Thing: x', { mine: true })] })]);
  drill(p, 'DEMO-1');
  assert.strictEqual(sumOf(p, 'DEMO-2'), 'Other Thing: x');
});

test('a sub-task compares with its task full title, not the stripped one', () => {
  const p = labelPage([node('DEMO-1', 'Acme Portal: GA', { kind: 'epic', children: [
    node('DEMO-2', 'Acme Portal: Review: docs', { children: [node('DEMO-3', 'Review: docs: fix', { kind: 'subtask', mine: true }), node('DEMO-4', 'Acme Portal: Review: docs: other', { kind: 'subtask', mine: true })] })] })]);
  drill(p, 'DEMO-1');
  assert.strictEqual(sumOf(p, 'DEMO-2'), 'Review: docs');
  drill(p, 'DEMO-2');
  assert.strictEqual(sumOf(p, 'DEMO-3'), 'Review: docs: fix', 'parent label is "Acme Portal:", not "Review:"');
  assert.strictEqual(sumOf(p, 'DEMO-4'), 'Review: docs: other');
});

test('an empty remainder keeps the full title', () => {
  const p = labelPage([node('DEMO-1', 'Acme Portal: GA', { kind: 'epic', children: [node('DEMO-2', 'Acme Portal:', { mine: true })] })]);
  drill(p, 'DEMO-1');
  assert.strictEqual(sumOf(p, 'DEMO-2'), 'Acme Portal:');
});

test('search results are not stripped', () => {
  const p = page(); p.send(state({ mode: 'all', columns: ['key', 'summary'], groups: labelTree([node('DEMO-1', 'Acme Portal: GA', { kind: 'epic' })]) }));
  search(p, 'widget'); p.advance(400);
  results(p, 1, [item('OTH-7', 'Acme Portal: threat model')]);
  assert.strictEqual(jiraRows(p)[0].querySelector('.col-summary').textContent, 'Acme Portal: threat model');
});

// ---- the Confluence side (note 420, "The sidebar")
const citem = (id, kind, title, o) => Object.assign({ id, kind, title, parentId: null, children: [], childrenLoaded: true, hasMore: false }, o);
const confData = (o) => Object.assign({
  note: null,
  spaces: [{ key: 'DEMO', name: 'Demo space', type: 'global' }, { key: 'OPS', name: 'Operations', type: 'global' }, { key: '~ann', name: 'Ann Example', type: 'personal' }],
  space: { key: 'DEMO', name: 'Demo space' }, recentSpaces: ['OPS'],
  roots: ['1001', '1002', '1003'], rootsHasMore: false,
  items: {
    1001: citem('1001', 'page', 'Handbook', { children: ['1004'] }),
    1004: citem('1004', 'page', 'Onboarding', { parentId: '1001', childrenLoaded: false }),
    1002: citem('1002', 'folder', 'Designs', { children: ['1005'] }),
    1005: citem('1005', 'whiteboard', 'Sketch wall', { parentId: '1002' }),
    1003: citem('1003', 'page', 'Roadmap', { childrenLoaded: false }),
  },
  mentions: [], mine: { items: [], hasMore: false }, open: { mine: false, tree: true }, loading: { spaces: false, tree: false, mine: false },
}, o);
const cstate = (c, o) => state(Object.assign({ side: 'confluence', confluenceEnabled: true, conf: confData(c) }, o));
const ctree = (p) => p.d.querySelector('.conf-tree');
const crows = (p) => [...ctree(p).querySelectorAll('.row[data-id]')].map((r) => r.dataset.id);
const crow = (p, id) => ctree(p).querySelector(`.row[data-id="${id}"]`);
const csearch = (p, text) => { const i = p.d.querySelector('input.conf-search'); i.value = text; i.dispatchEvent(new p.w.Event('input', { bubbles: true })); };
const sent = (p, type) => p.posted.filter((m) => m.type === type);
// the space's folder: its heading holds the arrow, the space's name with its ▾ and, in the name's place while a space is
// being picked, the box with its list
const shead = (p) => p.d.querySelector('.section[data-section="tree"]');
const sfold = (p) => shead(p).querySelector('.space-fold'), sname = (p) => shead(p).querySelector('.space-name');
const sbox = (p) => p.d.querySelector('input.space'), slist = (p) => p.d.querySelector('.space-list');
const sopts = (p) => [...slist(p).querySelectorAll('[role=option]')].map((o) => o.dataset.key);
const typeSpace = (p, text) => { const i = sbox(p); i.value = text; i.dispatchEvent(new p.w.Event('input', { bubbles: true })); };
const pressIn = (p, e, key) => { const ev = new p.w.KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }); e.dispatchEvent(ev); return ev; };
const visible = (e) => !!e && e.isConnected && !e.closest('[hidden]');
/** What shows of the space's heading: [the name, the box, the list]. */
const picking = (p) => [sname(p), sbox(p), slist(p)].map(visible);
const PICKING = [false, true, true], NAMED = [true, false, false];
/** A heading's words as they show, without its arrow and its ▾. */
const headText = (h) => [...h.childNodes].filter((n) => !n.hidden).map((n) => n.textContent).join('').replace(/^›|▾$/g, '');

test('switch: shown before the account when Confluence is on, aria-pressed on the current side, a click posts setSide', () => {
  const p = page(); p.send(state({ side: 'jira', confluenceEnabled: true, conf: confData() }));
  const sw = p.d.querySelector('.side-switch');
  assert.ok(sw && !sw.hidden);
  const [j, c] = [...sw.querySelectorAll('button')];
  assert.deepStrictEqual([j.textContent, c.textContent], ['Jira', 'Confluence']);
  assert.deepStrictEqual([j.getAttribute('aria-pressed'), c.getAttribute('aria-pressed')], ['true', 'false']);
  c.click();
  assert.deepStrictEqual(sent(p, 'setSide'), [{ type: 'setSide', side: 'confluence' }]);
  p.send(cstate());
  const [j2, c2] = [...p.d.querySelectorAll('.side-switch button')];
  assert.deepStrictEqual([j2.getAttribute('aria-pressed'), c2.getAttribute('aria-pressed')], ['false', 'true']);
  j2.click();
  assert.deepStrictEqual(sent(p, 'setSide').pop(), { type: 'setSide', side: 'jira' });
});

test('switch: hidden with Confluence off, and the Jira side shows even when side says confluence', () => {
  const p = page(); p.send(cstate({}, { confluenceEnabled: false }));
  const sw = p.d.querySelector('.side-switch');
  assert.ok(!sw || sw.hidden);
  assert.deepStrictEqual(keys(p), ['DEMO-1', 'DEMO-5']);
  assert.ok(!ctree(p) || ctree(p).hidden);
});

// Sean, 2026-12-25: "look at how we use underline for Focused or Others. Then, for jira sidebar, we use buttons, between
// jira and confluence. can we use the unerliine there as well. then on the same line, maybe we can show" his address,
// and "remove the signed in as and token file part?"
const topLine = (p) => p.d.querySelector('.top-line');
test('the top line: the switch, then the account\'s address alone, the same on both sides; hovering it says which sign-in it is', () => {
  const p = page();
  for (const s of [state({ side: 'jira', confluenceEnabled: true, conf: confData() }), cstate()]) {
    p.send(s);
    assert.deepStrictEqual([...topLine(p).children], [p.d.querySelector('.side-switch'), acct(p)], s.side);
    assert.deepStrictEqual([topLine(p).hidden, acct(p).hidden, acct(p).textContent, acct(p).title], [false, false, 'ann@example.com', 'Signed in as ann@example.com (API token)'], s.side);
  }
});

test('the top line while signing in says so and has no tooltip; signed out, the switch is alone on it', () => {
  const p = page(); p.send(cstate());
  p.send(cstate({}, { account: 'Signing in…', accountTip: null }));
  assert.deepStrictEqual([acct(p).hidden, acct(p).textContent, acct(p).title], [false, 'Signing in…', '']);
  p.send(cstate()); p.send(cstate({}, { signedIn: false }));
  assert.deepStrictEqual([topLine(p).hidden, p.d.querySelector('.side-switch').closest('[hidden]')], [false, null], 'the other side is still a click away');
  assert.deepStrictEqual([acct(p).hidden, acct(p).textContent, acct(p).title], [true, '', '']);
  // a sign-in under way with nobody to name yet
  p.send(cstate({}, { account: null, accountTip: null }));
  assert.strictEqual(acct(p).hidden, true);
});

test('the top line with Confluence off is the account alone, and gone while signed out', () => {
  const p = page(); assert.strictEqual(topLine(p).hidden, true, 'before the first state');
  p.send(state());
  assert.deepStrictEqual([...topLine(p).children], [acct(p)]);
  assert.deepStrictEqual([topLine(p).hidden, acct(p).textContent, acct(p).title], [false, 'ann@example.com', 'Signed in as ann@example.com (API token)']);
  p.send(state({ signedIn: false }));
  assert.strictEqual(topLine(p).hidden, true);
  // Confluence switched on, then off again
  p.send(cstate()); p.send(state());
  assert.deepStrictEqual([...topLine(p).children], [acct(p)]); assert.strictEqual(topLine(p).hidden, false);
});

test('a click on Jira | Confluence keeps the keyboard\'s focus on it as the other side shows', () => {
  const p = page(); p.send(state({ side: 'jira', confluenceEnabled: true, conf: confData() }));
  const c = p.d.querySelector('.side-switch .side-confluence'); c.focus(); c.click();
  p.send(cstate());
  assert.strictEqual(p.d.activeElement, c);
});

test('with the style sheet, a narrow sidebar takes the room from the address, never from the switch', () => {
  const p = page(), sheet = p.d.createElement('style'); sheet.textContent = CSS; p.d.head.append(sheet);
  p.send(cstate());
  const of = (e) => { const s = p.w.getComputedStyle(e); return [s.flexGrow, s.flexShrink, s.minWidth]; };
  const row = () => { const s = p.w.getComputedStyle(topLine(p)); return [s.display, s.alignItems, s.paddingLeft, s.paddingRight]; };
  assert.deepStrictEqual(row(), ['flex', 'baseline', '8px', '8px'], 'one line, from the sidebar\'s 8 px to 8 px before its edge');
  assert.ok(parseFloat(p.w.getComputedStyle(topLine(p)).gap) > 0, 'cut short, the address still stands clear of the switch');
  assert.deepStrictEqual(of(p.d.querySelector('.side-switch')).slice(0, 2), ['0', '0']);
  assert.deepStrictEqual(of(acct(p)), ['0', '1', '0px']);
  const s = p.w.getComputedStyle(acct(p));
  assert.deepStrictEqual([s.overflow, s.whiteSpace, s.textOverflow], ['hidden', 'nowrap', 'ellipsis'], 'cut short; its tooltip has it whole');
  assert.strictEqual(s.marginLeft, 'auto', 'at the line\'s end');
  // with Confluence off it starts where everything else in the sidebar does
  p.send(state());
  assert.deepStrictEqual([...row(), parseFloat(p.w.getComputedStyle(acct(p)).marginLeft)], ['flex', 'baseline', '8px', '8px', 0]);
});

test('with the style sheet, the address is small and grey, so it isn\'t taken for a third word of the switch', () => {
  const p = page(), sheet = p.d.createElement('style'); sheet.textContent = CSS; p.d.head.append(sheet);
  for (const s of [state({ side: 'jira', confluenceEnabled: true, conf: confData() }), cstate(), state()]) {
    p.send(s);
    const { fontSize, color } = p.w.getComputedStyle(acct(p));
    assert.deepStrictEqual([fontSize, color.toLowerCase()], ['11px', 'var(--vscode-descriptionforeground)'], `${s.side || 'jira'}, Confluence ${s.confluenceEnabled ? 'on' : 'off'}`);
  }
});

test('regression: the Jira side DOM is unchanged by the Confluence keys', () => {
  const a = page(); a.send(state());
  const b = page(); b.send(state({ side: 'jira', confluenceEnabled: false, conf: confData() }));
  assert.strictEqual(b.d.body.innerHTML, a.d.body.innerHTML);
  const c = page(); c.send(state({ side: 'jira', confluenceEnabled: true, conf: confData() }));
  c.d.querySelector('.side-switch').remove();
  assert.strictEqual(c.d.body.innerHTML, a.d.body.innerHTML);
  // and back from the Confluence side
  const e = page(); e.send(cstate()); e.send(state({ side: 'jira', confluenceEnabled: false, conf: confData() }));
  assert.strictEqual(e.d.body.innerHTML, a.d.body.innerHTML);
});

test('Confluence side: the top line, search, then the sections in order; no box for the space, no Mine | All', () => {
  const p = page(); p.send(cstate({ mentions: [{ id: 'm1', pageId: '1001', title: 'Handbook', byName: 'Bo Sample', at: null, lit: true }] }));
  assert.strictEqual(acct(p).textContent, 'ann@example.com');
  assert.ok(p.d.querySelector('.tree:not(.conf-tree)').hidden); assert.ok(p.d.querySelector('.controls:not(.conf-controls)').hidden);
  assert.strictEqual(mode(p).closest('[hidden]'), p.d.querySelector('.controls:not(.conf-controls)'));
  assert.deepStrictEqual([...p.d.querySelectorAll('.conf-controls input')].map((i) => i.placeholder), ['Search pages']);
  assert.deepStrictEqual([...p.d.querySelectorAll('input')].filter(visible).map((i) => i.placeholder), ['Search pages']);
  assert.deepStrictEqual([...ctree(p).querySelectorAll('.section')].map(headText), ['Mentions', 'My pages', 'Demo space']);
});

// ---- the space's folder (note 420, "The sidebar"; Sean, 2026-12-25: "don't we want to move the dropdown to the folder,
// combining them together?")
test("the space's folder: an arrow, the space's name and a ▾; pointing at the name shows its key", () => {
  const p = page(); p.send(cstate());
  assert.deepStrictEqual([...shead(p).children].filter(visible), [sfold(p), sname(p)]);
  assert.deepStrictEqual([...sname(p).children].map((e) => e.textContent), ['Demo space', '▾']);
  assert.strictEqual(sname(p).title, 'DEMO — Demo space\nPick another space');
  // both are buttons, which a key press reaches; the heading around them no longer is one
  assert.deepStrictEqual([sfold(p), sname(p)].map((b) => [b.tagName, b.type]), [['BUTTON', 'button'], ['BUTTON', 'button']]);
  assert.deepStrictEqual([shead(p).getAttribute('role'), shead(p).hasAttribute('tabindex'), shead(p).hasAttribute('aria-expanded')], [null, false, false]);
  assert.deepStrictEqual([sfold(p).getAttribute('aria-expanded'), sfold(p).getAttribute('aria-label')], ['true', 'Pages in Demo space']);
  assert.strictEqual(sname(p).getAttribute('aria-haspopup'), 'listbox');
  assert.strictEqual(sname(p).querySelector('.caret').getAttribute('aria-hidden'), 'true');
});

test('the name and its ▾ open the list of spaces in their place, the focus in its box; nothing is picked or folded', () => {
  for (const at of ['.space-label', '.caret']) {
    const p = page(), seen = []; p.w.Element.prototype.scrollIntoView = function (o) { seen.push([this, o.block]); };
    p.send(cstate()); p.posted.length = 0;
    assert.deepStrictEqual(picking(p), NAMED);
    sname(p).querySelector(at).click();
    assert.deepStrictEqual(picking(p), PICKING, at);
    assert.ok(visible(sfold(p)), 'the arrow stays');
    assert.strictEqual(sbox(p).closest('.section'), shead(p), "in the folder's heading");
    // what is in the box is selected: the first letter typed replaces it
    assert.strictEqual(p.d.activeElement, sbox(p));
    assert.deepStrictEqual([sbox(p).value, sbox(p).selectionStart, sbox(p).selectionEnd], ['DEMO — Demo space', 0, 'DEMO — Demo space'.length]);
    assert.deepStrictEqual(seen, [[sbox(p).parentNode, 'nearest']], 'brought into view, its list too: the folder can be far down');
    assert.ok(sbox(p).parentNode.contains(slist(p)));
    assert.deepStrictEqual(p.posted, []);
  }
});

test('its box is the shared combobox: roles, Recent first, type to filter by key or name', () => {
  const p = page(); p.send(cstate()); sname(p).click();
  assert.deepStrictEqual([sbox(p).getAttribute('role'), sbox(p).getAttribute('aria-expanded'), sbox(p).placeholder], ['combobox', 'true', 'Pick a space']);
  assert.deepStrictEqual([slist(p).getAttribute('role'), slist(p).id], ['listbox', sbox(p).getAttribute('aria-controls')]);
  assert.deepStrictEqual(sopts(p), ['OPS', 'DEMO', '~ann']);
  assert.deepStrictEqual([...slist(p).querySelectorAll('.section')].map((h) => h.textContent), ['Recent', 'All spaces']);
  typeSpace(p, 'ann'); assert.deepStrictEqual(sopts(p), ['~ann']);
  typeSpace(p, 'op'); assert.deepStrictEqual(sopts(p), ['OPS']);
});

test("the project box, which is always there, has nobody to tell that its list closed", () => {
  const p = page(), errors = []; p.w.addEventListener('error', (e) => { errors.push(e.message); e.preventDefault(); });
  p.send(state()); const i = p.d.querySelector('input.project');
  i.focus(); pressIn(p, i, 'Escape'); i.blur(); i.focus(); pressIn(p, i, 'Enter');
  assert.deepStrictEqual([errors, visible(i)], [[], true]);
  assert.strictEqual(sent(p, 'setProject').length, 1);
});

test("the arrow and the rest of the heading fold the folder; the name, the box and its list don't", () => {
  const p = page(); p.send(cstate({ loading: { spaces: false, tree: true, mine: false } })); p.posted.length = 0;
  assert.deepStrictEqual([...shead(p).children].filter(visible), [sfold(p), sname(p), shead(p).querySelector('.loading')]);
  for (const e of [sfold(p).querySelector('.twisty'), sfold(p), shead(p), shead(p).querySelector('.loading')]) e.click();
  assert.deepStrictEqual(p.posted, Array(4).fill({ type: 'toggleSection', name: 'tree' }));
  p.posted.length = 0;
  sname(p).click(); sbox(p).click(); slist(p).querySelector('.section').click();
  assert.deepStrictEqual(p.posted, []);
  slist(p).querySelector('.option').click();
  assert.deepStrictEqual(p.posted, [{ type: 'setSpace', key: 'OPS' }]);
});

test('Escape closes the list and the focus goes to the name; leaving closes it and takes no focus; neither picks or folds', () => {
  const p = page(); p.send(cstate()); p.posted.length = 0;
  sname(p).click(); typeSpace(p, 'op'); pressIn(p, sbox(p), 'Escape');
  assert.deepStrictEqual(picking(p), NAMED); assert.strictEqual(p.d.activeElement, sname(p));
  // opened again it is whole: nothing is left of what was typed
  sname(p).click();
  assert.deepStrictEqual([sbox(p).value, sopts(p)], ['DEMO — Demo space', ['OPS', 'DEMO', '~ann']]);
  const search = p.d.querySelector('input.conf-search'), took = []; sname(p).addEventListener('focus', () => took.push('name'));
  search.focus();
  assert.deepStrictEqual(picking(p), NAMED); assert.strictEqual(p.d.activeElement, search);
  // the whole view left, as for the editor: the box loses the focus to nothing in the page
  sname(p).click(); sbox(p).dispatchEvent(new p.w.Event('blur'));
  assert.deepStrictEqual(picking(p), NAMED); assert.strictEqual(p.d.activeElement, p.d.body);
  assert.deepStrictEqual(took, []);
  assert.deepStrictEqual([...sent(p, 'setSpace'), ...sent(p, 'toggleSection')], []);
});

test('Enter picks the lit space and the focus goes to the name; a click picks one and the focus stays away; each once', () => {
  const p = page(); p.send(cstate()); p.posted.length = 0;
  sname(p).click(); pressIn(p, sbox(p), 'ArrowDown'); pressIn(p, sbox(p), 'ArrowDown'); pressIn(p, sbox(p), 'Enter');
  assert.deepStrictEqual(p.posted, [{ type: 'setSpace', key: '~ann' }]);
  assert.deepStrictEqual(picking(p), NAMED); assert.strictEqual(p.d.activeElement, sname(p));
  p.posted.length = 0;
  sname(p).click(); slist(p).querySelector('[data-key="OPS"]').click();
  assert.deepStrictEqual(p.posted, [{ type: 'setSpace', key: 'OPS' }]);
  assert.deepStrictEqual(picking(p), NAMED); assert.strictEqual(p.d.activeElement, p.d.body);
});

// the folder's keys, Enter and Space, are its buttons' own: a space typed in the box folded it, had the heading listened
test('in the box a space is a space, and Enter with nothing found leaves the list open', () => {
  const p = page(); p.send(cstate()); sname(p).click(); p.posted.length = 0;
  assert.strictEqual(pressIn(p, sbox(p), ' ').defaultPrevented, false);
  typeSpace(p, 'demo s'); assert.deepStrictEqual(sopts(p), ['DEMO']);
  typeSpace(p, 'zzz'); assert.strictEqual(slist(p).querySelector('.empty').textContent, 'No matching spaces');
  pressIn(p, sbox(p), 'Enter');
  assert.deepStrictEqual(picking(p), PICKING); assert.deepStrictEqual(p.posted, []);
});

test('a state that comes while the list is open leaves the box, the focus, what is typed and the lit space', () => {
  const spaces = [...confData().spaces, { key: 'OPA', name: 'Open air', type: 'global' }];
  const p = page(); p.send(cstate({ spaces }));
  sname(p).click(); typeSpace(p, 'op'); pressIn(p, sbox(p), 'ArrowDown');
  const box = sbox(p), lit = () => slist(p).querySelector('.option.active').dataset.key;
  assert.deepStrictEqual([sopts(p), lit()], [['OPA', 'OPS'], 'OPS']);
  p.send(cstate({ spaces: [...spaces, { key: 'OPB', name: 'Open bay', type: 'global' }], open: { mine: true, tree: false }, loading: { spaces: true, tree: true, mine: true } }));
  assert.strictEqual(sbox(p), box); assert.strictEqual(p.d.activeElement, box);
  assert.deepStrictEqual(picking(p), PICKING);
  assert.deepStrictEqual([box.value, sopts(p), lit()], ['op', ['OPA', 'OPB', 'OPS'], 'OPS']);
});

test("the parts keep their order at every state: what is above the space's heading goes above it, its pages and the results under it", () => {
  const p = page(), full = cstate({ mentions: [{ id: 'm1', pageId: '1001', title: 'Handbook', byName: 'Bo Sample', at: null, lit: true }],
    open: { mine: true, tree: true }, mine: { items: [{ id: '2001', title: 'My notes', spaceKey: 'OPS' }], hasMore: false } });
  const parts = () => [...ctree(p).children].map((e) => e.dataset.section || e.dataset.mention || e.dataset.id || e.textContent);
  p.send(cstate()); assert.deepStrictEqual(parts(), ['mine', 'tree', '1001', '1002', '1003']);
  const head = shead(p);
  for (let i = 0; i < 2; i++) { p.send(full); assert.deepStrictEqual(parts(), ['Mentions', 'm1', 'mine', '2001', 'tree', '1001', '1002', '1003']); }
  assert.strictEqual(shead(p), head, 'one heading, kept in the page');
  csearch(p, 'road'); p.advance(400);
  const id = sent(p, 'confSearch').pop().id, found = (o) => { p.send({ type: 'confSearchResults', id, query: 'road', ...o }); return parts().slice(parts().indexOf('tree') + 1); };
  // a result that is above already, in the folder or in My pages, isn't listed twice
  const known = [{ id: '1003', title: 'Roadmap', spaceKey: 'DEMO' }, { id: '2001', title: 'My notes', spaceKey: 'OPS' }];
  assert.deepStrictEqual(found({ items: [...known, { id: '3001', title: 'Road trip', spaceKey: 'OPS' }] }), ['1003', 'Confluence results', '3001']);
  assert.deepStrictEqual(parts().slice(0, 5), ['Mentions', 'm1', 'mine', '2001', 'tree']);
  assert.deepStrictEqual(found({ items: known }), ['1003', 'Confluence results', 'No other matches']);
  assert.deepStrictEqual(found({ error: 'Confluence search failed' }), ['1003', 'Confluence results', 'Confluence search failed']);
});

test("a folder with no pages to show says why, under its heading; More is for all of it, not for a search's matches", () => {
  const p = page(), under = () => { const all = [...ctree(p).children]; return all.slice(all.indexOf(shead(p)) + 1).map((e) => e.textContent); };
  p.send(cstate({ roots: [], items: {}, loading: { spaces: false, tree: true, mine: false } })); assert.deepStrictEqual(under(), ['Loading…']);
  p.send(cstate({ roots: [], items: {} })); assert.deepStrictEqual(under(), ['Nothing here']);
  p.send(cstate({ rootsHasMore: true })); assert.strictEqual(under().length, 4); assert.ok(ctree(p).lastElementChild.matches('.row.more[data-more="root"]'));
  csearch(p, 'road'); assert.deepStrictEqual([crows(p), ctree(p).querySelector('.row.more')], [['1003'], null]);
  csearch(p, 'zz'); assert.deepStrictEqual(under(), ['No matches']);
});

test('no space picked yet: the heading says Pick a space, with no arrow and nothing under it; a click anywhere on it opens the list', () => {
  for (const at of [shead, sname]) {
    const p = page(); p.send(cstate({ space: null, roots: [], items: {} })); p.posted.length = 0;
    assert.strictEqual(headText(shead(p)), 'Pick a space');
    assert.deepStrictEqual([sfold(p).disabled, sfold(p).textContent, sname(p).title], [true, '', '']);
    assert.strictEqual(shead(p).nextElementSibling, null);
    at(p).click();
    assert.deepStrictEqual(picking(p), PICKING); assert.strictEqual(p.d.activeElement, sbox(p));
    assert.strictEqual(sbox(p).value, ''); assert.deepStrictEqual(p.posted, []);
    // and with one picked the arrow is there
    p.send(cstate());
    assert.deepStrictEqual([sfold(p).disabled, sfold(p).textContent], [false, '›']);
  }
  // My pages has pages without one, and folds as ever
  const p = page(); p.send(cstate({ space: null, roots: [], items: {} })); p.posted.length = 0;
  ctree(p).querySelector('[data-section="mine"]').click();
  assert.deepStrictEqual([picking(p), p.posted], [NAMED, [{ type: 'toggleSection', name: 'mine' }]]);
});

test("while a space loads its heading has the name the list has for it, else its key", () => {
  const p = page(); p.send(cstate({ space: { key: 'OPS', name: null }, roots: [], items: {} }));
  assert.deepStrictEqual([headText(shead(p)), sname(p).title], ['Operations', 'OPS — Operations\nPick another space']);
  p.send(cstate({ space: { key: 'OPS', name: null }, spaces: [], roots: [], items: {} }));
  assert.deepStrictEqual([headText(shead(p)), sname(p).title], ['OPS', 'OPS\nPick another space']);
  sname(p).click(); assert.strictEqual(sbox(p).value, 'OPS');
});

test('the list goes with its folder: signed out, on the Jira side or with no Confluence at all, it is closed when the folder is back', () => {
  for (const away of [cstate({}, { signedIn: false }), state({ side: 'jira', confluenceEnabled: true, conf: confData() }), state()]) {
    const p = page(); p.send(cstate()); sname(p).click(); typeSpace(p, 'op');
    p.send(away); assert.strictEqual(p.d.querySelector('input.space'), null);
    p.send(cstate()); assert.deepStrictEqual(picking(p), NAMED);
    sname(p).click(); assert.deepStrictEqual([picking(p), sopts(p)], [PICKING, ['OPS', 'DEMO', '~ann']]);
  }
});

test('the arrow and the name keep the focus when a state comes', () => {
  const p = page(); p.send(cstate());
  for (const b of [sfold(p), sname(p)]) {
    b.focus(); p.send(cstate({ open: { mine: false, tree: false } })); p.send(cstate());
    assert.strictEqual(p.d.activeElement, b);
  }
});

test('Mentions: only with mentions; rows pulse, show title and who, and post openMention', () => {
  const p = page(); p.send(cstate());
  assert.ok(!ctree(p).textContent.includes('Mentions'));
  p.send(cstate({ mentions: [{ id: 'm1', pageId: '1001', title: 'Handbook', byName: 'Bo Sample', at: '2026-11-19T10:00:00.000Z', lit: true }] }));
  const r = ctree(p).querySelector('.row.mention');
  assert.ok(r.classList.contains('pulse'));
  assert.ok(r.textContent.includes('Handbook') && r.textContent.includes('Bo Sample'));
  assert.ok(r.getAttribute('title').includes('Bo Sample'));
  r.click();
  assert.deepStrictEqual(sent(p, 'openMention'), [{ type: 'openMention', id: 'm1' }]);
});

test('My pages: collapsed by default; the header toggles; open lists pages with More', () => {
  const p = page(); p.send(cstate({ mine: { items: [{ id: '2001', title: 'My notes', spaceKey: 'OPS' }], hasMore: true } }));
  const head = () => ctree(p).querySelector('.section[data-section="mine"]');
  assert.strictEqual(head().getAttribute('aria-expanded'), 'false');
  assert.ok(!head().querySelector('.twisty').classList.contains('open'));
  assert.strictEqual(crow(p, '2001'), null);
  head().click();
  assert.deepStrictEqual(sent(p, 'toggleSection'), [{ type: 'toggleSection', name: 'mine' }]);
  p.send(cstate({ open: { mine: true, tree: true }, mine: { items: [{ id: '2001', title: 'My notes', spaceKey: 'OPS' }], hasMore: true } }));
  assert.strictEqual(head().getAttribute('aria-expanded'), 'true'); assert.ok(head().querySelector('.twisty').classList.contains('open'));
  const r = crow(p, '2001');
  assert.strictEqual(r.querySelector('.col-title').textContent, 'My notes'); assert.strictEqual(r.querySelector('.col-space').textContent, 'OPS');
  r.click();
  assert.deepStrictEqual(sent(p, 'openPage'), [{ type: 'openPage', id: '2001' }]);
  ctree(p).querySelector('.row.more[data-more="mine"]').click();
  assert.deepStrictEqual(sent(p, 'moreMine'), [{ type: 'moreMine' }]);
  // Enter and Space fold it too, and do nothing else: a space would move the view down
  p.posted.length = 0;
  assert.deepStrictEqual(['Enter', ' ', 'a'].map((key) => pressIn(p, head(), key).defaultPrevented), [true, true, false]);
  assert.deepStrictEqual(p.posted, Array(2).fill({ type: 'toggleSection', name: 'mine' }));
});

test('page tree: open by default under the space name; rows show the title with a tooltip; its folder shut, no page and its name still picks', () => {
  const p = page(); p.send(cstate());
  const arrow = () => [sfold(p).getAttribute('aria-expanded'), sfold(p).querySelector('.twisty').classList.contains('open')];
  assert.deepStrictEqual(arrow(), ['true', true]);
  assert.deepStrictEqual(crows(p), ['1001', '1002', '1003']);
  const r = crow(p, '1001');
  assert.strictEqual(r.querySelector('.col-title').textContent, 'Handbook');
  assert.ok(r.getAttribute('title').includes('Handbook'));
  p.send(cstate({ open: { mine: false, tree: false }, rootsHasMore: true }));
  assert.deepStrictEqual(arrow(), ['false', false]);
  assert.strictEqual(shead(p).nextElementSibling, null);
  sname(p).click(); assert.deepStrictEqual(picking(p), PICKING);
});

test('page tree: a twisty on an unloaded item posts expandPage once; a loaded one opens locally and stays open across updates', () => {
  const p = page(); p.send(cstate());
  crow(p, '1001').querySelector('.twisty').click();
  assert.deepStrictEqual(crows(p), ['1001', '1004', '1002', '1003']);
  assert.deepStrictEqual(sent(p, 'expandPage'), []);
  assert.ok(crow(p, '1004').getAttribute('title').includes('Handbook'), 'tooltip has the path');
  crow(p, '1003').querySelector('.twisty').click();
  assert.deepStrictEqual(sent(p, 'expandPage'), [{ type: 'expandPage', id: '1003' }]);
  assert.strictEqual(sent(p, 'openPage').length, 0);
  const items = Object.assign({}, confData().items, { 1003: citem('1003', 'page', 'Roadmap', { children: ['1006'] }), 1006: citem('1006', 'page', 'Q1 plan', { parentId: '1003' }) });
  p.send(cstate({ items }));
  assert.deepStrictEqual(crows(p), ['1001', '1004', '1002', '1003', '1006']);
  assert.strictEqual(crow(p, '1006').querySelector('.twisty').textContent, '', 'a loaded leaf has no twisty');
});

test('page tree: folders open no tab; pages and other kinds post openPage { id }', () => {
  const p = page(); p.send(cstate());
  crow(p, '1002').querySelector('.col-title').click();
  assert.strictEqual(sent(p, 'openPage').length, 0);
  assert.ok(crows(p).includes('1005'), 'clicking a folder opens it in the tree');
  crow(p, '1005').click(); crow(p, '1003').querySelector('.col-title').click();
  assert.deepStrictEqual(sent(p, 'openPage'), [{ type: 'openPage', id: '1005' }, { type: 'openPage', id: '1003' }]);
});

test('page tree: More rows post morePages for an item and for the top level', () => {
  const items = Object.assign({}, confData().items, { 1001: citem('1001', 'page', 'Handbook', { children: ['1004'], hasMore: true }) });
  const p = page(); p.send(cstate({ items, rootsHasMore: true }));
  ctree(p).querySelector('.row.more[data-more="root"]').click();
  crow(p, '1001').querySelector('.twisty').click();
  ctree(p).querySelector('.row.more[data-more="1001"]').click();
  assert.deepStrictEqual(sent(p, 'morePages'), [{ type: 'morePages', id: null }, { type: 'morePages', id: '1001' }]);
});

test('page tree: loading and note', () => {
  const p = page(); p.send(cstate({ roots: [], items: {}, loading: { spaces: false, tree: true, mine: false }, note: "This sign-in can't use Confluence yet" }));
  assert.ok(visible(shead(p).querySelector('.loading')));
  assert.strictEqual(p.d.querySelector('.note').textContent, "This sign-in can't use Confluence yet");
  assert.ok(!p.d.querySelector('.note').hidden);
});

test('search: typing filters loaded titles at once, keeping ancestors', () => {
  const p = page(); p.send(cstate());
  csearch(p, 'sketch');
  assert.deepStrictEqual(crows(p), ['1002', '1005']);
  csearch(p, '');
  assert.deepStrictEqual(crows(p), ['1001', '1002', '1003']);
});

test('search: from 3 characters and 400 ms it posts confSearch; only the latest answer shows under Confluence results', () => {
  const p = page(); p.send(cstate());
  csearch(p, 'ro'); p.advance(1000);
  assert.deepStrictEqual(sent(p, 'confSearch'), []);
  csearch(p, 'roa'); p.advance(399); csearch(p, 'road'); p.advance(399);
  assert.deepStrictEqual(sent(p, 'confSearch'), []);
  p.advance(1);
  assert.deepStrictEqual(sent(p, 'confSearch').map((m) => m.query), ['road']);
  csearch(p, 'roadm'); p.advance(400);
  const [first, second] = sent(p, 'confSearch').map((m) => m.id);
  assert.ok(second > first);
  p.send({ type: 'confSearchResults', id: first, query: 'road', items: [{ id: '3001', title: 'Old', spaceKey: 'OPS' }] });
  assert.ok(!ctree(p).textContent.includes('Confluence results'));
  p.send({ type: 'confSearchResults', id: second, query: 'roadm', items: [{ id: '1003', title: 'Roadmap', spaceKey: 'DEMO' }, { id: '3002', title: 'Roadmap 2027', spaceKey: 'OPS' }] });
  const kids = [...ctree(p).children], at = kids.findIndex((k) => k.textContent === 'Confluence results');
  assert.ok(at >= 0);
  const after = kids.slice(at + 1).filter((k) => k.dataset.id).map((k) => k.dataset.id);
  assert.deepStrictEqual(after, ['3002'], 'pages already shown are not repeated');
  ctree(p).querySelector('.row[data-id="3002"]').click();
  assert.deepStrictEqual(sent(p, 'openPage'), [{ type: 'openPage', id: '3002' }]);
  p.send({ type: 'confSearchResults', id: second, query: 'roadm', error: 'Confluence search failed' });
  assert.ok(ctree(p).textContent.includes('Confluence search failed'));
});

test('search: a pasted page URL offers Open this page, which posts openPage { url }', () => {
  const p = page(); p.send(cstate());
  const url = 'https://example.atlassian.net/wiki/spaces/DEMO/pages/1009/Some+page';
  csearch(p, url); p.advance(400);
  const r = ctree(p).querySelector('.row.open-url');
  assert.strictEqual(r.textContent, 'Open this page');
  r.click();
  assert.deepStrictEqual(sent(p, 'openPage'), [{ type: 'openPage', url }]);
  assert.deepStrictEqual(sent(p, 'confSearch'), [], 'a URL is not searched');
  csearch(p, 'https://example.atlassian.net/wiki/x/AbC');
  assert.ok(ctree(p).querySelector('.row.open-url'));
  csearch(p, 'plain words');
  assert.strictEqual(ctree(p).querySelector('.row.open-url'), null);
});

test('Confluence text goes in as text only', () => {
  const bad = '<img src=x onerror=alert(1)>';
  const p = page(); p.send(cstate({
    note: bad, spaces: [{ key: 'DEMO', name: bad, type: 'global' }], space: { key: 'DEMO', name: bad },
    items: { 1001: citem('1001', 'page', bad) }, roots: ['1001'],
    mentions: [{ id: 'm1', pageId: '1001', title: bad, byName: bad, at: null, lit: true }],
    open: { mine: true, tree: true }, mine: { items: [{ id: '2001', title: bad, spaceKey: bad }], hasMore: false },
  }, { account: bad, accountTip: bad }));
  assert.deepStrictEqual([acct(p).textContent, acct(p).title], [bad, bad]);
  csearch(p, 'img'); p.advance(400);
  p.send({ type: 'confSearchResults', id: sent(p, 'confSearch').pop().id, query: 'img', items: [{ id: '3001', title: bad, spaceKey: bad }] });
  assert.strictEqual(headText(shead(p)), bad);
  sname(p).click();
  assert.strictEqual(p.d.querySelector('img'), null);
  assert.strictEqual(crow(p, '1001').querySelector('.col-title').textContent, bad);
  assert.strictEqual(crow(p, '3001').querySelector('.col-title').textContent, bad);
  assert.strictEqual(crow(p, '2001').querySelector('.col-space').textContent, bad);
  assert.strictEqual(ctree(p).querySelector('.row.mention .col-by').textContent, bad);
  assert.strictEqual(p.d.querySelector('#space-list .option').textContent, 'DEMO — ' + bad);
  assert.strictEqual(p.d.querySelector('.note').textContent, bad);
});

test('the CSS styles the space list and the Confluence rows like the Jira ones', () => {
  assert.ok(/input\.space/.test(CSS) && /\.space-list \.option\.active/.test(CSS));
  assert.ok(/\.row \.col-title/.test(CSS) && /\.section\.toggle/.test(CSS));
});

// the ticket list's 8 px (note 410, "The path row in blue, the rows under it not indented") is its own: the
// Confluence side is as it was
test('with the style sheet, the Confluence side\'s headings and notes keep their 12 px', () => {
  const p = page(), sheet = p.d.createElement('style'); sheet.textContent = CSS; p.d.head.append(sheet);
  p.send(cstate({ mentions: [{ id: 'm1', pageId: '1001', title: 'Handbook', byName: 'Bo Sample', at: null, lit: true }], open: { mine: true, tree: true } }));
  const left = (e) => p.w.getComputedStyle(e).paddingLeft;
  const heading = ctree(p).querySelector('.section:not(.toggle)'), quiet = ctree(p).querySelector('.empty');
  assert.deepStrictEqual([heading.textContent, quiet.textContent], ['Mentions', 'Nothing here']);
  assert.deepStrictEqual([left(heading), left(quiet)], ['12px', '12px']);
});

test('signed out on the Confluence side shows Sign In and no Confluence controls', () => {
  const p = page(); p.send(cstate({}, { signedIn: false }));
  assert.ok(!p.d.querySelector('button.signin').hidden);
  p.send(cstate({}, { signedIn: false, signInForm: true }));
  assert.ok(p.d.querySelector('button.signin').hidden);
  assert.ok(!p.d.querySelector('form.signin-form').hidden, 'the form on the Confluence side too');
  assert.ok(p.d.querySelector('.conf-controls').hidden);
  assert.strictEqual(ctree(p).querySelector('.row'), null);
});

// jsdom's style engine ignores !important here, so the cascade is checked on the CSS itself: a browser honors it (ticket.css relies on the same rule)
test('the CSS hides [hidden] over any display rule, so the Confluence side shows no Jira controls', () => {
  assert.match(CSS, /^\[hidden\]\s*\{\s*display:\s*none\s*!important;?\s*\}/m);
  const p = page(); p.send(cstate());
  assert.strictEqual(p.d.querySelector('.controls:not(.conf-controls)').hidden, true, 'the Jira search, project and period are hidden on the Confluence side');
  assert.strictEqual(p.d.querySelector('.conf-controls').hidden, false);
});

test('while the space tree or My pages loads, its section header says so, even with rows already shown', () => {
  const p = page();
  const head = (name) => p.d.querySelector(`.section.toggle[data-section="${name}"]`);
  const loading = (name) => visible(head(name).querySelector('.loading'));
  p.send(cstate({ loading: { spaces: false, tree: true, mine: false } }));
  assert.ok(loading('tree'), 'the tree header shows it is loading');
  assert.strictEqual(head('tree').querySelector('.loading').textContent, 'Loading…');
  assert.strictEqual(head('tree').getAttribute('aria-busy'), 'true');
  // in a narrow side bar the box needs the room
  sname(p).click(); assert.ok(!loading('tree'), 'not beside the open box');
  p.send(cstate({ loading: { spaces: false, tree: true, mine: false } })); assert.ok(!loading('tree'), 'nor when a state comes then');
  pressIn(p, sbox(p), 'Escape'); assert.ok(loading('tree'));
  p.send(cstate({ loading: { spaces: false, tree: false, mine: false } }));
  assert.ok(!loading('tree'), 'and stops once it has loaded');
  assert.strictEqual(head('tree').hasAttribute('aria-busy'), false);
  p.send(cstate({ open: { mine: true, tree: true }, loading: { spaces: false, tree: false, mine: true } }));
  assert.ok(loading('mine'), 'My pages too');
  p.send(cstate({ loading: { spaces: false, tree: true, mine: false }, open: { mine: false, tree: false } }));
  assert.ok(loading('tree'), 'a collapsed section shows it too');
});

test('twisties share one fixed-width box: open is a class, the glyph is the same, a leaf is an empty box', () => {
  // a page with children has the glyph, a page without the empty box (a Jira row has none: its › is at its end)
  const c = page(); c.send(cstate({ items: Object.assign({}, confData().items, { 1003: citem('1003', 'page', 'Roadmap') }) }));
  const shut = crow(c, '1001').querySelector('.twisty'), leaf = crow(c, '1003').querySelector('.twisty');
  assert.ok(!shut.classList.contains('open')); assert.ok(!leaf.classList.contains('open'));
  assert.strictEqual(shut.textContent, '›'); assert.strictEqual(leaf.textContent, '');
  for (const t of [shut, leaf]) assert.strictEqual(t.className.split(' ')[0], 'twisty');
  assert.match(CSS, /^\.twisty \{[^}]*width: 8px;[^}]*flex: none;/m);
  assert.match(CSS, /^\.twisty\.open \{ transform: rotate\(90deg\); \}/m);
  assert.doesNotMatch(CSS, /\.twisty[^{]*\{[^}]*\bwidth: (?!8px)/);
});

test('css: the key sits close to the expand arrow', () => {
  const rule = (CSS.match(/\.twisty \{([^}]*)\}/) || [])[1] || '';
  assert.match(rule, /width: 8px/, 'a box just wider than the glyph');
  assert.match(rule, /margin-right: -3px/, 'less than the row\'s gap between the arrow and the key');
});

// A section head (My pages, the space's page tree) has the twisty a row has, so it needs the row's gap too: without
// it the -3px above put the section's name on its own arrow (Sean, 2026-11-29: "the confluence page list, the first 2
// nodes are cut from left side")
test('css: a section\'s name sits clear of its arrow, in line with the titles of the rows under it', () => {
  const rule = (sel) => (CSS.match(new RegExp('^' + sel.replace(/\./g, '\\.') + ' \\{([^}]*)\\}', 'm')) || [])[1] || '';
  const px = (r, prop) => { const m = r.match(new RegExp('(?:^|[ ;])' + prop + ': (-?\\d+)px')); return m ? Number(m[1]) : 0; };
  const tw = rule('.twisty');
  // where the text after the arrow starts: the row's own left padding, the arrow's box and what follows it, the gap
  const textAt = (r, padding) => padding + px(tw, 'width') + px(tw, 'margin-right') + px(r, 'gap');
  const head = textAt(rule('.section.toggle'), px(rule('.section.toggle'), 'padding-left'));
  const row = textAt(rule('.row'), px(rule('.row.depth0'), 'padding-left'));
  assert.ok(head >= px(tw, 'width'), `the name starts after the arrow's ${px(tw, 'width')}px box, not at ${head}px`);
  assert.strictEqual(head, row, 'where a top-level page\'s title starts');
});

/** The style sheet put in the page: a function that gives an element's own px for a property, and one for its words. */
function styled(p) {
  const sheet = p.d.createElement('style'); sheet.textContent = CSS; p.d.head.append(sheet);
  const css = (e, prop) => p.w.getComputedStyle(e)[prop];
  return { css, px: (e, prop) => parseFloat(css(e, prop)) || 0 };
}

test("with the style sheet, the space's arrow and name stand where My pages' do", () => {
  const p = page(), { css, px } = styled(p); p.send(cstate());
  const mine = ctree(p).querySelector('[data-section="mine"]'), head = shead(p);
  // a gap counts only in a flex box
  assert.deepStrictEqual([mine, head].map((h) => css(h, 'display')), ['flex', 'flex']);
  const sum = (e, ...props) => props.reduce((n, prop) => n + px(e, prop), 0);
  const arrow = (h) => { const tw = h.querySelector('.twisty'); return [px(h, 'paddingLeft'), tw]; };
  const [mineAt, mineTw] = arrow(mine), [headAt, headTw] = arrow(head);
  const mineName = mineAt + sum(mineTw, 'width', 'marginRight') + px(mine, 'gap');
  const headArrow = headAt + sum(sfold(p), 'marginLeft', 'paddingLeft');
  const headName = headArrow + sum(headTw, 'width', 'marginRight') + sum(sfold(p), 'paddingRight', 'marginRight') + px(head, 'gap') + sum(sname(p), 'marginLeft', 'paddingLeft');
  assert.deepStrictEqual([headArrow, headName], [mineAt, mineName]);
  assert.strictEqual(headName, 11);
});

// in Chrome the arrow's ring was a sliver at the side bar's edge, a click just over the name's words folded the folder, and
// the ▾ made the heading a pixel higher than My pages'
test("css: the space's arrow has a whole ring, its name takes a click close over and under its words, and its heading is as high as My pages'", () => {
  const p = page(), { css, px } = styled(p); p.send(cstate());
  const head = shead(p), name = sname(p);
  // the -3px after an arrow stands after its button here: in it, the button would be that much narrower than its arrow
  assert.deepStrictEqual([px(sfold(p), 'marginRight'), px(sfold(p).querySelector('.twisty'), 'marginRight')], [-3, 0]);
  assert.match(cssRule('.space-head button:focus-visible'), /outline-offset: -1px/, 'the arrow starts at the edge');
  // what the name has over and under its words doesn't make the heading higher, nor does it reach the row below
  assert.deepStrictEqual(['Top', 'Bottom'].map((s) => [px(name, 'padding' + s), px(name, 'margin' + s)]), [[2, -2], [2, -2]]);
  assert.ok(px(name, 'paddingBottom') <= px(head, 'paddingBottom'));
  // the ▾ comes from another font, whose lines are higher
  assert.strictEqual(css(name.querySelector('.caret'), 'lineHeight'), '1');
  assert.strictEqual(css(name, 'alignItems'), 'baseline', 'the ▾ on the line its words are on');
});

test("css: a long space's name is cut short, never its ▾; its box and list have a box's own words, not the heading's capitals", () => {
  const p = page(), { css, px } = styled(p); p.send(cstate());
  const label = sname(p).querySelector('.space-label');
  assert.deepStrictEqual(['overflow', 'textOverflow', 'whiteSpace'].map((x) => css(label, x)), ['hidden', 'ellipsis', 'nowrap']);
  // a flex box is no narrower than its words unless it may be: the button, then the words in it
  for (const e of [sname(p), label]) assert.match(css(e, 'minWidth'), /^0(px)?$/, e.className);
  assert.strictEqual(css(sname(p), 'display'), 'flex');
  assert.match(cssRule('.space-head .caret'), /flex: none; margin-left: 4px/);
  assert.match(cssRule('.space-fold:disabled'), /visibility: hidden/, 'with no space the arrow goes and its room stays');
  const picker = sbox(p).parentNode;
  assert.deepStrictEqual(['fontWeight', 'letterSpacing', 'textTransform'].map((x) => css(picker, x)), ['400', 'normal', 'none']);
  assert.match(css(picker, 'minWidth'), /^0(px)?$/);
  // it takes what the arrow leaves of the row, as far as the search box above it goes; only its spaces are to be clicked
  assert.match(cssRule('.space-head .picker'), /(^|[ ;])flex: 1;/);
  assert.strictEqual(px(shead(p), 'paddingRight') + px(picker, 'marginRight'), px(p.d.querySelector('.conf-controls'), 'paddingRight'));
  assert.strictEqual(css(picker, 'cursor'), 'default');
  // the name looks as the heading does, not as a button; under the pointer it gets the background a branch's gets in Repos
  for (const x of ['font', 'letter-spacing', 'text-transform', 'color']) assert.match(cssRule('.space-head button'), new RegExp(`(^|[ ;])${x}: inherit`));
  assert.match(cssRule('.space-head button'), /background: none/);
  assert.match(cssRule('.space-head .space-name:hover'), /background: var\(--vscode-toolbar-hoverBackground, var\(--vscode-list-hoverBackground\)\)/);
  assert.match(cssRule('.space-head button:focus-visible'), /outline: 1px solid var\(--vscode-focusBorder\)/);
});

// ---- the root's Connections page (note 110): a link while the view shows a lost connection
const connLink = (p) => [...p.d.querySelectorAll('button')].find((b) => b.textContent === 'All connections…');

test('signed out, with the root there, the Jira side offers All connections…', () => {
  const p = page();
  p.send(state({ signedIn: false, error: 'Sign in to Jira', groups: [], connections: true }));
  const link = connLink(p);
  assert.ok(link && !link.hidden);
  assert.ok(link.classList.contains('link'));
  link.click();
  assert.deepStrictEqual(p.posted.at(-1), { type: 'connections' });
  p.send(state({ signedIn: false, error: 'Sign in to Jira', groups: [], connections: false }));
  assert.ok(!connLink(p) || connLink(p).hidden, 'not without the root');
  p.send(state({ connections: true }));
  assert.ok(!connLink(p) || connLink(p).hidden, 'not while signed in');
});

test('the Confluence side offers it signed out, or with its note, and not otherwise', () => {
  const p = page();
  p.send(cstate({}, { signedIn: false, connections: true }));
  assert.ok(connLink(p) && !connLink(p).hidden, 'signed out');
  connLink(p).click();
  assert.deepStrictEqual(p.posted.at(-1), { type: 'connections' });
  p.send(cstate({ note: "Confluence isn't available with this sign-in" }, { connections: true }));
  assert.ok(connLink(p) && !connLink(p).hidden, 'with its note');
  p.send(cstate({}, { connections: true }));
  assert.ok(connLink(p).hidden, 'connected, no note');
  p.send(cstate({ note: "Confluence isn't available with this sign-in" }, { connections: false }));
  assert.ok(connLink(p).hidden, 'not without the root');
});

// ---- the Recent drop-down under each search box
const NOW = Date.parse('2027-02-01T12:00:00Z');
const recentP = (side) => {
  const p = side === 'confluence' ? page() : page();
  p.w.Date.now = () => NOW;
  p.send(side === 'confluence' ? cstate({}) : state());
  const box = p.d.querySelector(side === 'confluence' ? 'input.conf-search' : 'input.search:not(.conf-search)');
  const list = () => p.d.querySelector('.recent');
  const asks = () => p.posted.filter((m) => m.type === (side === 'confluence' ? 'confRecent' : 'recent'));
  const reply = (o) => p.send(Object.assign({ type: side === 'confluence' ? 'confRecentResults' : 'recentResults', id: asks().at(-1).id, items: [] }, o));
  return { p, box, list, asks, reply, rowsOf: () => [...p.d.querySelectorAll('.recent .row')] };
};
const jt = (key, o) => Object.assign({ key, summary: key + ' title', at: NOW - 5 * 60000 }, o);

test('recent: focusing the empty Jira box asks, shows Loading… the first time, then the rows with icon, key, summary and time', () => {
  const r = recentP('jira');
  assert.ok(!r.list() || r.list().hidden);
  r.box.focus();
  assert.strictEqual(r.asks().length, 1);
  assert.ok(/^Recent/.test(r.list().textContent) && /Loading…/.test(r.list().textContent));
  r.reply({ items: [jt('DEMO-9', { at: NOW }), jt('DEMO-8', { at: NOW - 3600e3 }), jt('DEMO-7', { at: NOW - 3 * 86400e3 }), jt('DEMO-6', { at: NOW - 14 * 86400e3 }), jt('DEMO-5', { at: null })] });
  const rows = r.rowsOf();
  assert.deepStrictEqual(rows.map((x) => x.dataset.key), ['DEMO-9', 'DEMO-8', 'DEMO-7', 'DEMO-6', 'DEMO-5']);
  assert.deepStrictEqual(rows.map((x) => x.querySelector('.col-ago').textContent), ['now', '1 h', '3 d', '2 w', '']);
  assert.strictEqual(rows[0].querySelector('.col-key').textContent, 'DEMO-9');
  assert.strictEqual(rows[0].querySelector('.col-summary').textContent, 'DEMO-9 title');
  assert.ok(!r.p.d.querySelector('.recent .type-icon'), 'no issue-type icon (Sean: "no icon")');
  assert.strictEqual(r.p.d.querySelector('.recent .col-ago').textContent, 'now');
  assert.ok(!r.p.d.querySelector('.recent .recent-note'), 'no note when Jira was read');
  assert.ok(/box-shadow/.test(CSS) && /\.recent\b/.test(CSS));
});

test('recent: minutes show as "5 m"; the fallback shows its line; the tree stays underneath', () => {
  const r = recentP('jira');
  r.box.focus();
  r.reply({ items: [jt('DEMO-9')], fallback: true });
  assert.strictEqual(r.rowsOf()[0].querySelector('.col-ago').textContent, '5 m');
  assert.strictEqual(r.p.d.querySelector('.recent .recent-note').textContent, "From VS Code only: Jira couldn't be read.");
  assert.ok(r.p.d.querySelectorAll('.tree .row').length > 0, 'the tree is still drawn');
});

test('recent: each focus asks again; the last list shows at once and the latest answer wins', () => {
  const r = recentP('jira');
  r.box.focus(); r.reply({ items: [jt('DEMO-9')] });
  r.box.blur(); assert.ok(!r.list() || r.list().hidden);
  r.box.focus();
  assert.strictEqual(r.asks().length, 2);
  assert.deepStrictEqual(r.rowsOf().map((x) => x.dataset.key), ['DEMO-9'], 'the last list, not Loading…');
  const second = r.asks()[1].id;
  r.box.blur(); r.box.focus();
  const third = r.asks()[2].id;
  assert.ok(second < third);
  r.p.send({ type: 'recentResults', id: second, items: [jt('OLD-1')] });
  assert.deepStrictEqual(r.rowsOf().map((x) => x.dataset.key), ['DEMO-9'], 'an old answer is dropped');
  r.p.send({ type: 'recentResults', id: third, items: [jt('NEW-1')] });
  assert.deepStrictEqual(r.rowsOf().map((x) => x.dataset.key), ['NEW-1']);
});

test('recent: picking a row opens the ticket and closes the list; Up/Down/Enter work from the box', () => {
  const r = recentP('jira');
  r.box.focus(); r.reply({ items: [jt('DEMO-9'), jt('DEMO-8')] });
  r.rowsOf()[1].dispatchEvent(new r.p.w.MouseEvent('mousedown', { bubbles: true, cancelable: true }));
  r.rowsOf()[1].click();
  assert.deepStrictEqual(r.p.posted.at(-1), { type: 'open', key: 'DEMO-8' });
  assert.ok(!r.list() || r.list().hidden);
  r.box.click(); r.reply({ items: [jt('DEMO-9'), jt('DEMO-8')] });   // still focused: a click on the box asks again
  const key = (k) => r.box.dispatchEvent(new r.p.w.KeyboardEvent('keydown', { key: k, bubbles: true, cancelable: true }));
  key('ArrowDown'); key('ArrowDown'); key('ArrowUp');
  assert.deepStrictEqual(r.rowsOf().map((x) => x.classList.contains('active')), [true, false]);
  key('ArrowDown');
  key('Enter');
  assert.deepStrictEqual(r.p.posted.at(-1), { type: 'open', key: 'DEMO-8' });
  assert.ok(!r.list() || r.list().hidden);
});

test('recent: Esc, typing and blur close it; typing then searches as before', () => {
  const r = recentP('jira');
  r.box.focus(); r.reply({ items: [jt('DEMO-9')] });
  r.box.dispatchEvent(new r.p.w.KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
  assert.ok(!r.list() || r.list().hidden);
  r.box.blur(); r.box.focus(); r.reply({ items: [jt('DEMO-9')] });
  r.box.value = 'wid'; r.box.dispatchEvent(new r.p.w.Event('input', { bubbles: true }));
  assert.ok(!r.list() || r.list().hidden);
  r.p.advance(400);
  assert.strictEqual(r.p.posted.at(-1).type, 'search');
  r.box.blur(); r.box.value = ''; r.box.dispatchEvent(new r.p.w.Event('input', { bubbles: true }));
  r.box.focus(); r.reply({ items: [jt('DEMO-9')] });
  r.box.blur();
  assert.ok(!r.list() || r.list().hidden, 'blur not into the list closes it');
});

// 2026-12-15, Sean: "there's no way to hide the recent list other than pressing esc" (and a tablet has no Esc)
test('recent: a tap or click outside the box and the list closes it; one inside does not', () => {
  for (const side of ['jira', 'confluence']) {
    const r = recentP(side);
    const list = r.box.parentNode.querySelector('.recent');   // this box's own list (the helper's is the first on the page)
    r.box.focus(); r.reply({ items: [jt('DEMO-9')] });
    const down = (target) => target.dispatchEvent(new r.p.w.Event('pointerdown', { bubbles: true }));
    down(list); down(r.box);
    assert.ok(!list.hidden, side + ': a tap on the list or the box leaves it open');
    down(r.p.d.body);
    assert.ok(list.hidden, side + ': a tap elsewhere closes it');
    r.box.click(); r.reply({ items: [jt('DEMO-9')] });
    assert.ok(!list.hidden, side + ': the box tapped again opens it again');
  }
});

test('recent: its × closes it, posting nothing; the sidebar losing focus closes it too', () => {
  const r = recentP('jira');
  r.box.focus(); r.reply({ items: [jt('DEMO-9')] });
  const x = r.p.d.querySelector('.recent .close');
  assert.ok(x, 'a close button by the Recent heading');
  assert.strictEqual(x.getAttribute('aria-label'), 'Close Recent');
  const before = r.p.posted.length;
  x.dispatchEvent(new r.p.w.MouseEvent('mousedown', { bubbles: true, cancelable: true }));
  x.click();
  assert.ok(r.list().hidden);
  assert.strictEqual(r.p.posted.length, before, 'nothing opened or asked');
  r.box.click(); r.reply({ items: [jt('DEMO-9')] });
  assert.ok(!r.list().hidden);
  r.p.w.dispatchEvent(new r.p.w.Event('blur'));
  assert.ok(r.list().hidden, 'the sidebar lost focus (a click in the editor, say)');
});

test('recent: titles and keys are text, never markup', () => {
  const r = recentP('jira');
  r.box.focus(); r.reply({ items: [jt('DEMO-9', { summary: '<b>bold</b><img src=x onerror=alert(1)>' })] });
  const s = r.rowsOf()[0].querySelector('.col-summary');
  assert.strictEqual(s.textContent, '<b>bold</b><img src=x onerror=alert(1)>');
  assert.strictEqual(s.children.length, 0);
});

test('recent pages: the Confluence box shows pages only; picking opens the page tab; fallback line', () => {
  const r = recentP('confluence');
  r.box.focus();
  assert.strictEqual(r.asks().length, 1);
  assert.strictEqual(r.p.posted.filter((m) => m.type === 'recent').length, 0, 'never a Jira ask from this box');
  r.reply({ items: [{ id: '55', title: '<b>Plan</b>', at: NOW - 2 * 3600e3 }, { id: '56', title: 'Notes', at: null }], fallback: true });
  const rows = r.rowsOf();
  assert.strictEqual(rows[0].querySelector('.col-title').textContent, '<b>Plan</b>');
  assert.strictEqual(rows[0].querySelector('.col-title').children.length, 0);
  assert.deepStrictEqual(rows.map((x) => x.querySelector('.col-ago').textContent), ['2 h', '']);
  assert.strictEqual(r.p.d.querySelector('.recent .recent-note').textContent, "From VS Code only: Confluence couldn't be read.");
  rows[1].click();
  assert.deepStrictEqual(r.p.posted.at(-1), { type: 'openPage', id: '56' });
  assert.ok(!r.list() || r.list().hidden);
});

// ---- Needs you (note 621)
const nrow = (o) => Object.assign({ key: 'jira:ACME-412', kind: 'jira', id: 'ACME-412', title: 'Rotate the deploy keys', url: 'https://example.invalid/browse/ACME-412',
  why: 'mention', by: 'Ben Doe', avatar: '', text: 'can you check the staging', where: 'comment', time: '2026-12-12T09:30:00.000Z' }, o);
const needs = (rs, o) => ({ rows: rs, count: rs.length, checked: true, signedIn: true, ...o });
const whys = (p) => [...p.d.querySelectorAll('.needs-row .why')].map((e) => e.textContent);

test('Needs you is first, above the switch, on both sides', () => {
  for (const [conf, side] of [[true, 'confluence'], [true, 'jira'], [false, 'jira']]) {
    const p = page(); p.send(state({ confluenceEnabled: conf, side, needs: needs([nrow()]) }));
    assert.ok(p.d.body.firstElementChild.classList.contains('needs-head'), `${conf} ${side}`);
    const kids = [...p.d.body.children];
    assert.strictEqual(kids[1], p.d.querySelector('.needs'), `${conf} ${side}`);
    assert.strictEqual(kids[2], topLine(p), `${conf} ${side}`);
    assert.strictEqual(!!topLine(p).querySelector('.side-switch'), conf, `${conf} ${side}`);
  }
});

test('hidden while signed out', () => {
  const p = page(); p.send(state({ needs: needs([nrow()], { signedIn: false }) }));
  assert.ok(p.d.querySelector('.needs-head').hidden);
});

test('rows show the key and title, and the reason line', () => {
  const p = page(); p.send(state({ needs: needs([
    nrow(), nrow({ key: 'a', where: 'description', text: '' }),
    nrow({ key: 'b', why: 'assigned', by: 'Ana Lima', text: '' }), nrow({ key: 'c', why: 'assigned', by: 'Ana Lima', text: 'take this one' }),
    nrow({ key: 'd', why: 'comment', text: 'sign-off is missing' }),
    nrow({ key: 'e', kind: 'conf', id: '9', where: 'body', text: '' }), nrow({ key: 'f', kind: 'conf', id: '9', where: 'body', text: 'hi' })]) }));
  assert.deepStrictEqual(whys(p), ['Ben Doe mentioned you: can you check the staging', 'Ben Doe mentioned you in the description',
    'Assigned to you by Ana Lima', 'Assigned to you by Ana Lima: take this one', 'Ben Doe commented: sign-off is missing',
    'Ben Doe mentioned you', 'Ben Doe mentioned you: hi']);
  const first = p.d.querySelector('.needs-row .line');
  assert.strictEqual(first.querySelector('.needs-id').textContent, 'ACME-412');
  assert.strictEqual(first.querySelector('.name').textContent, 'Rotate the deploy keys');
});

test('a close of a ticket he reported says who closed it, to what, and their words', () => {
  const p = page(); p.send(state({ needs: needs([
    nrow({ key: 'a', why: 'closed', by: 'Ana Lima', status: 'Closed (Done)', text: 'role created in stage' }),
    nrow({ key: 'b', why: 'closed', by: 'Automation for Jira', status: 'Closed-Verified (No longer applicable)', text: '' }),
    nrow({ key: 'c', why: 'closed', by: 'Ana Lima', text: '' })]) }));
  assert.deepStrictEqual(whys(p), ['Ana Lima closed it as Closed (Done): role created in stage',
    'Automation for Jira closed it as Closed-Verified (No longer applicable)', 'Ana Lima closed it']);
});

test('a page row is marked as a page', () => {
  const p = page(); p.send(state({ needs: needs([nrow({ kind: 'conf', title: 'Release checklist v8' }), nrow({ key: 'x' })]) }));
  const [a, b] = p.d.querySelectorAll('.needs-row');
  assert.strictEqual(a.querySelector('.page-mark').getAttribute('aria-label'), 'Confluence page');
  assert.strictEqual(a.querySelector('.name').textContent, 'Release checklist v8');
  assert.strictEqual(b.querySelector('.page-mark'), null);
});

test('count on the heading; Nothing needs you.; Checking… before the first poll', () => {
  const p = page(); p.send(state({ needs: needs([nrow(), nrow({ key: 'y' })]) }));
  assert.match(p.d.querySelector('.needs-head').textContent, /^.?Needs you2$/);
  p.send(state({ needs: needs([]) }));
  assert.strictEqual(p.d.querySelector('.needs .empty').textContent, 'Nothing needs you.');
  assert.strictEqual(p.d.querySelector('.needs-line').textContent, '');
  p.send(state({ needs: needs([], { checked: false }) }));
  assert.strictEqual(p.d.querySelector('.needs .empty').textContent, 'Checking…');
});

const OFF = { line: '1 rule off', hover: 'Switched off: tickets assigned to you.\nIts switch is …',
  empty: 'Nothing needs you. Switched off: tickets assigned to you.' };

test('the heading says how many rules are off, with their names on hover, folded or not', () => {
  const head = (o, rs = [nrow()]) => { const p = page(); p.send(state({ needs: needs(rs, o) })); const e = p.d.querySelector('.needs-off');
    return [p.d.querySelector('.needs-line').textContent, e.hidden, e.textContent, e.title]; };
  assert.deepStrictEqual(head({ off: null }), ['1', true, '', '']);
  assert.deepStrictEqual(head({ off: OFF }), ['1', false, '1 rule off', OFF.hover]);
  assert.deepStrictEqual(head({ off: OFF }, []), ['', false, '1 rule off', OFF.hover]);
  const p = page(); p.send(state({ needs: needs([nrow()], { off: OFF }) }));
  const h = p.d.querySelector('.needs-head'), e = p.d.querySelector('.needs-off');
  assert.strictEqual(e.previousElementSibling, p.d.querySelector('.needs-line'));
  h.click();
  assert.deepStrictEqual([e.hidden, e.textContent], [false, '1 rule off']);
  p.send(state({ needs: needs([nrow()], { off: null }) }));   // while folded too
  assert.deepStrictEqual([e.hidden, e.textContent], [true, '']);
  p.send(state({ needs: needs([nrow()], { off: OFF }) }));
  assert.deepStrictEqual([e.hidden, e.textContent], [false, '1 rule off']);
  h.click();
  p.send(state({ needs: needs([nrow()], { off: null }) }));   // on again
  assert.deepStrictEqual([e.hidden, e.textContent, e.title], [true, '', '']);
  p.send(state({ needs: needs([nrow()], { off: OFF }) }));
  p.send(state({ needs: needs([nrow()], { off: OFF, signedIn: false }) }));   // the section is hidden
  assert.deepStrictEqual([e.hidden, e.textContent, e.title], [true, '', '']);
});

test('the empty line names what is off, once Needs you has been checked', () => {
  const p = page();
  const empty = (o) => { p.send(state({ needs: needs([], o) })); return p.d.querySelector('.needs .empty').textContent; };
  assert.deepStrictEqual([empty({ off: null }), empty({ off: OFF }), empty({ off: null, checked: false }), empty({ off: OFF, checked: false })],
    ['Nothing needs you.', OFF.empty, 'Checking…', 'Checking…']);
  // the line that names what is off has the heading's hover; the two others have none
  const hover = (o) => { p.send(state({ needs: needs([], o) })); return p.d.querySelector('.needs .empty').title; };
  assert.deepStrictEqual([hover({ off: OFF }), hover({ off: null }), hover({ off: OFF, checked: false })], [OFF.hover, '', '']);
  // with a row there, there is no empty line, with no rule off or with one
  for (const off of [null, OFF]) {
    p.send(state({ needs: needs([nrow()], { off }) }));
    assert.strictEqual(p.d.querySelector('.needs .empty'), null, off ? 'one off' : 'none off');
  }
});

test('css: "1 rule off" is dim as the count is, and in a narrow side bar the words before it are cut first', () => {
  const p = page(), { css, px } = styled(p); p.send(state({ needs: needs([nrow()], { off: OFF }) }));
  const h = p.d.querySelector('.needs-head'), line = h.querySelector('.needs-line'), off = h.querySelector('.needs-off');
  const dim = (e) => ['fontWeight', 'textTransform', 'letterSpacing', 'color'].map((x) => css(e, x));
  assert.deepStrictEqual(dim(off), dim(line));
  assert.deepStrictEqual(dim(off).slice(0, 3), ['400', 'none', 'normal']);
  // the words before it shrink, with an ellipsis, on one line
  assert.deepStrictEqual(['minWidth', 'overflow', 'textOverflow'].map((x) => css(line, x)), ['0px', 'hidden', 'ellipsis']);
  assert.notStrictEqual(css(line, 'flexShrink'), '0');
  // it doesn't shrink. Nothing in the row wraps, neither it nor the heading's name, a bare text node (jsdom doesn't
  // hand the heading's white-space down to them)
  assert.deepStrictEqual([css(off, 'flexShrink'), css(h, 'whiteSpace')], ['0', 'nowrap']);
  // with no count it is as far from the name as the count is: an empty line takes no room, nor the gap before it
  assert.strictEqual(px(h, 'gap') + px(off, 'marginLeft'), 6);
  assert.notStrictEqual(css(line, 'display'), 'none');
  p.send(state({ needs: needs([], { off: OFF }) }));
  assert.strictEqual(css(line, 'display'), 'none');
});

// the arrow was on the name's first letter, as My pages' had been until 1.1.22 (in Sean's screenshot of 2026-12-25)
test("Needs you's arrow is the other headings', clear of its name and over the start of its rows, on both sides", () => {
  for (const send of [state, (o) => cstate({}, o)]) {
    const p = page(), { css, px } = styled(p); p.send(send({ needs: needs([nrow()]) }));
    const h = p.d.querySelector('.needs-head'), tw = h.querySelector('.twisty'), line = h.querySelector('.needs-line');
    assert.deepStrictEqual([tw.textContent, tw.classList.contains('open')], ['›', true]);
    const arrow = px(h, 'paddingLeft'), name = arrow + px(tw, 'width') + px(tw, 'marginRight') + px(h, 'gap');
    assert.deepStrictEqual(['display', 'alignItems', 'cursor'].map((x) => css(h, x)), ['flex', 'baseline', 'pointer']);   // a gap counts only in a flex box
    assert.deepStrictEqual([arrow, name], [px(p.d.querySelector('.needs-row'), 'paddingLeft'), 19]);
    assert.strictEqual(px(h, 'gap') + px(line, 'marginLeft'), 6, 'the count as far from the name as it was');
    h.click(); assert.deepStrictEqual([tw.textContent, tw.classList.contains('open')], ['›', false]);
  }
});

// Sean, 2026-12-28: "jira has the same issue": the arrow's place stayed empty before the name
test('css: empty, Needs you starts at the 8 px where the boxes and rows do, on both sides; with a row its arrow has its place', () => {
  for (const send of [state, (o) => cstate({}, o)]) {
    const p = page(), { css, px } = styled(p); p.send(send({ needs: needs([]) }));
    const h = p.d.querySelector('.needs-head'), tw = h.querySelector('.twisty');
    assert.deepStrictEqual([css(tw, 'display'), px(h, 'paddingLeft')], ['none', 8]);
    p.send(send({ needs: needs([nrow()]) }));
    assert.deepStrictEqual([css(tw, 'display'), px(tw, 'width')], ['inline-block', 8]);
  }
  // a row of the tree with no arrow keeps the arrow's place, so that names line up under each other
  const p = page(), { css } = styled(p), row = p.d.body.appendChild(p.d.createElement('div')); row.className = 'row';
  const none = row.appendChild(p.d.createElement('span')); none.className = 'twisty';
  assert.strictEqual(css(none, 'display'), 'inline-block');
});

test('the heading folds with a click, Enter and Space, and stays folded across updates', () => {
  const p = page(); p.send(state({ needs: needs([nrow()]) }));
  const h = p.d.querySelector('.needs-head'), list = p.d.querySelector('.needs');
  h.click(); assert.ok(list.hidden); assert.strictEqual(h.getAttribute('aria-expanded'), 'false');
  p.send(state({ needs: needs([nrow(), nrow({ key: 'z' })]) })); assert.ok(p.d.querySelector('.needs').hidden);
  h.dispatchEvent(new p.w.KeyboardEvent('keydown', { key: 'Enter', bubbles: true })); assert.ok(!list.hidden);
  h.dispatchEvent(new p.w.KeyboardEvent('keydown', { key: ' ', bubbles: true })); assert.ok(list.hidden);
});

// Sean, 2026-12-27: "need you folders on sidebars, they currently are still clickable when empty. can we make it not
// clickable when empty?"
test('empty, the heading is a plain line: no click, key or arrow, its words under it also after he had folded it', () => {
  const p = page(); p.d.head.append(Object.assign(p.d.createElement('style'), { textContent: fs.readFileSync(path.join(__dirname, '..', 'media', 'sidebar.css'), 'utf8') }));
  p.send(state({}));   // it is in the page from the first state on
  const h = p.d.querySelector('.needs-head'), list = p.d.querySelector('.needs'), key = (k) => h.dispatchEvent(new p.w.KeyboardEvent('keydown', { key: k, bubbles: true }));
  const is = () => [h.getAttribute('role'), h.tabIndex, h.getAttribute('aria-expanded'), h.querySelector('.twisty').textContent, p.w.getComputedStyle(h).cursor, list.hidden];
  const PLAIN = [null, -1, null, '', 'default', false], OPEN = ['button', 0, 'true', '›', 'pointer', false], FOLDED = ['button', 0, 'false', '›', 'pointer', true];
  p.send(state({ needs: needs([], { checked: false }) })); assert.deepStrictEqual(is(), PLAIN, 'Checking… too');
  p.send(state({ needs: needs([]) }));
  h.click(); key('Enter'); key(' '); h.click();
  assert.deepStrictEqual([is(), list.textContent], [PLAIN, 'Nothing needs you.'], 'a click or a key does nothing');
  key('Enter'); p.send(state({ needs: needs([nrow()]) })); assert.deepStrictEqual(is(), OPEN, 'a ticket comes: it folds again, and is open');
  h.click(); assert.deepStrictEqual(is(), FOLDED);
  p.send(state({ needs: needs([]) })); assert.deepStrictEqual([is(), list.textContent], [PLAIN, 'Nothing needs you.'], 'folded by him: its words show all the same');
  p.send(state({ needs: needs([nrow()]) })); assert.deepStrictEqual(is(), FOLDED, 'and his fold is kept');
  h.click(); p.d.querySelector('.needs-row .clear').focus(); p.send(state({ needs: needs([]) }));
  assert.strictEqual(p.d.activeElement, h, 'the last row cleared by the keyboard: the focus is on the heading, not lost');
});

test('clicking a row posts needsOpen; Clear posts needsClear and does not open; Enter on Clear clears', () => {
  const p = page(); p.send(state({ needs: needs([nrow()]) })); p.posted.length = 0;
  p.d.querySelector('.needs-row .name').click();
  assert.deepStrictEqual(p.posted, [{ type: 'needsOpen', key: 'jira:ACME-412' }]); p.posted.length = 0;
  const c = p.d.querySelector('.needs-row .clear');
  assert.strictEqual(c.title, 'Clear: done, or not for me');
  c.click(); assert.deepStrictEqual(p.posted, [{ type: 'needsClear', key: 'jira:ACME-412', at: '2026-12-12T09:30:00.000Z' }]); p.posted.length = 0;
  c.dispatchEvent(new p.w.KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
  assert.deepStrictEqual(p.posted, [{ type: 'needsClear', key: 'jira:ACME-412', at: '2026-12-12T09:30:00.000Z' }]);
  // a close with what was said just after it: as far as that
  p.send(state({ needs: needs([nrow({ why: 'closed', upTo: '2026-12-12T09:31:10.000Z' })]) })); p.posted.length = 0;
  p.d.querySelector('.needs-row .clear').click();
  assert.deepStrictEqual(p.posted, [{ type: 'needsClear', key: 'jira:ACME-412', at: '2026-12-12T09:31:10.000Z' }]);
});

test('the photo is the avatar when there is one, else the initials; an error shows the initials', () => {
  const p = page(); p.send(state({ needs: needs([nrow({ avatar: 'https://example.invalid/bc.png' }), nrow({ key: 'n', by: 'Ana Lima' })]) }));
  const [a, b] = p.d.querySelectorAll('.needs-row');
  assert.strictEqual(a.querySelector('img').getAttribute('src'), 'https://example.invalid/bc.png');
  assert.ok(a.querySelector('.initials').hidden);
  assert.strictEqual(b.querySelector('img'), null);
  assert.strictEqual(b.querySelector('.initials').textContent, 'AL'); assert.ok(!b.querySelector('.initials').hidden);
  a.querySelector('img').dispatchEvent(new p.w.Event('error'));
  assert.strictEqual(a.querySelector('img'), null); assert.ok(!a.querySelector('.initials').hidden);
});

test("search, project, period and space don't narrow it", () => {
  const ns = needs([nrow(), nrow({ key: 'jira:ACME-9', id: 'ACME-9', title: 'Other' })]);
  const text = (p) => [...p.d.querySelectorAll('.needs-row')].map((r) => r.dataset.needs + '|' + r.textContent);
  const p = page(); p.send(state({ needs: ns })); const before = text(p);
  search(p, 'zzz-nothing');
  p.send(state({ needs: ns, project: 'OTH', quarter: 'any' }));
  assert.deepStrictEqual(text(p), before);
  const c = page(); c.send(cstate({}, { needs: ns })); const cb = text(c);
  const box = c.d.querySelector('input.conf-search'); box.value = 'zzz-nothing'; box.dispatchEvent(new c.w.Event('input', { bubbles: true }));
  c.send(cstate({ space: { key: 'OPS', name: 'Operations' }, roots: [], items: {} }, { needs: ns }));
  assert.deepStrictEqual(text(c), cb); assert.strictEqual(cb.length, 2);
});

test('a state update keeps focus on the same Needs you row, its button that had it, or the heading', async () => {
  const p = page(); const ns = () => needs([nrow(), nrow({ key: 'jira:ACME-9', id: 'ACME-9' })]);
  p.send(state({ needs: ns() }));
  const row = () => p.d.querySelector('.needs-row[data-needs="jira:ACME-9"]');
  row().focus(); p.send(state({ needs: ns() }));
  assert.strictEqual(p.d.activeElement, row());
  for (const is of ['clear', 'rowchat']) {
    row().querySelector('.' + is).focus();
    const took = []; p.d.addEventListener('focus', (e) => took.push(e.target.className), true);
    p.send(state({ needs: ns() })); await null;
    assert.strictEqual(p.d.activeElement, row().querySelector('.' + is));
    assert.deepStrictEqual(took, ['row needs-row', is], 'the row first: until it is hovered or has the focus its buttons are hidden, and take none');
  }
  p.d.querySelector('.needs-head').focus(); p.send(state({ needs: ns() }));
  assert.strictEqual(p.d.activeElement, p.d.querySelector('.needs-head'));
  row().focus(); p.send(state({ needs: needs([nrow()]) }));   // its row went: the heading
  assert.strictEqual(p.d.activeElement, p.d.querySelector('.needs-head'));
});

test("hovering a row shows the person, the words' first lines, and the date and time", () => {
  const p = page(); p.send(state({ needs: needs([nrow({ text: 'line one\nline two\nline three' })]) }));
  const t = p.d.querySelector('.needs-row').title;
  assert.ok(t.includes('Ben Doe') && t.includes('line one line two') && !t.includes('line three') && t.includes('2026'));
});

// the side bar dragged closed (note 101, 2026-12-20): the host hears when the view is at the side bar's
// minimum width, so it can tell a drag that shut the side bar from Ctrl+B
test("the host hears when the view is at the side bar's minimum width, and when it is wide again", () => {
  const p = page();
  const narrow = () => p.posted.filter((m) => m.type === 'sideBarNarrow').map((m) => m.narrow);
  const width = (w) => { p.w.innerWidth = w; p.w.dispatchEvent(new p.w.Event('resize')); };
  assert.deepStrictEqual(narrow(), [], 'wide at load: nothing to say');
  width(170); width(172);
  assert.deepStrictEqual(narrow(), [true], 'at the minimum, said once');
  width(0);
  assert.deepStrictEqual(narrow(), [true], 'hidden is no width');
  width(300);
  assert.deepStrictEqual(narrow(), [true, false], 'wide again');
  width(0);
  assert.deepStrictEqual(narrow(), [true, false], 'hidden from wide, as Ctrl+B does: nothing said');
  const n = page(undefined, 176);
  assert.deepStrictEqual(n.posted.filter((m) => m.type === 'sideBarNarrow').map((m) => m.narrow), [true], 'at the minimum when loaded: said at once');
});

// A click is a press and a release on the same row. A state arriving in between rebuilt every row, so the browser
// dropped the click (Sean, 2026-12-21: the first click on a ticket after picking a project did nothing). A state
// arriving while the button is down waits, and the latest one is painted just after the click.
test('a state arriving between press and release waits, so the click still opens its ticket', () => {
  const p = page(); p.send(state());
  const press = (t, type) => t.dispatchEvent(new p.w.MouseEvent(type, { bubbles: true, button: 0 }));
  const row = p.d.querySelector('.row[data-key="DEMO-5"]'), n = p.posted.length;
  press(row, 'pointerdown');
  p.send(state({ groups: [{ id: 'g', title: 'Epics', nodes: [node('DEMO-5', 'Beta epic', { kind: 'epic' }), node('DEMO-9', 'Gamma epic', { kind: 'epic' })] }] }));
  p.send(state({ groups: [{ id: 'g', title: 'Epics', nodes: [node('DEMO-5', 'Beta epic', { kind: 'epic' }), node('DEMO-8', 'Delta epic', { kind: 'epic' })] }] }));
  assert.ok(row.isConnected, 'the pressed row is still there');
  assert.deepStrictEqual(keys(p), ['DEMO-1', 'DEMO-5'], 'nothing painted while the button is down');
  press(row, 'pointerup'); row.click();
  assert.deepStrictEqual(p.posted.slice(n), [{ type: 'open', key: 'DEMO-5' }], 'the click opened its ticket');
  p.advance(0);
  assert.deepStrictEqual(keys(p), ['DEMO-5', 'DEMO-8'], 'then the latest state is painted');
});

test('a held state is painted when the press ends some other way', () => {
  for (const end of ['pointercancel', 'blur']) {
    const p = page(); p.send(state());
    p.d.querySelector('.row[data-key="DEMO-5"]').dispatchEvent(new p.w.MouseEvent('pointerdown', { bubbles: true, button: 0 }));
    p.send(state({ groups: [{ id: 'g', title: 'Epics', nodes: [node('DEMO-8', 'Delta epic', { kind: 'epic' })] }] }));
    if (end === 'blur') p.w.dispatchEvent(new p.w.Event('blur')); else p.d.body.dispatchEvent(new p.w.MouseEvent(end, { bubbles: true }));
    p.advance(0);
    assert.deepStrictEqual(keys(p), ['DEMO-8'], end);
  }
});

test('a right-button press does not hold states', () => {
  const p = page(); p.send(state());
  p.d.querySelector('.row[data-key="DEMO-5"]').dispatchEvent(new p.w.MouseEvent('pointerdown', { bubbles: true, button: 2 }));
  p.send(state({ groups: [{ id: 'g', title: 'Epics', nodes: [node('DEMO-8', 'Delta epic', { kind: 'epic' })] }] }));
  assert.deepStrictEqual(keys(p), ['DEMO-8']);
});

// ---- the folders above the project picker (Sean, 2026-12-23): "can we have 2 new folders? like ones that i filed and
// ones that i'm assigned to? before the … dropdown?"
const FOLDERS = ['assigned', 'filed'];
const fhead = (p, name) => p.d.querySelector(`.folders .section[data-section="${name}"]`);
const flist = (p, name) => fhead(p, name).nextElementSibling;
const frows = (p, name) => [...flist(p, name).querySelectorAll('.row:not(.more)')].map((r) => r.dataset.key);
const fnotes = (p, name) => [...flist(p, name).querySelectorAll('.empty')].map((e) => e.textContent);
const fmore = (p, name) => flist(p, name).querySelector('.row.more');
// a folder's ticket as the host sends it, assigned to someone else unless told
const fitem = (key, o) => ({ key, summary: key + ' title', who: 'Bo', assignee: 'Bo Sample', owner: 'other', status: null, statusName: 'To Do', mine: false, type: 'Task', labels: [], ...o });
const fopen = (items, o) => ({ open: true, items, more: false, loading: false, failed: false, ...o });
const fstate = (folders, o) => state({ folders: { assigned: { open: false }, filed: { open: false }, ...folders }, ...o });

test('two folders between the search box and the project box, both shut until opened', () => {
  // the first state is a host's that hasn't said anything of them
  for (const st of [state(), fstate({})]) {
    const p = page(); p.send(st);
    assert.deepStrictEqual([...p.d.querySelector('.controls').children].map((e) => e.className), ['search-wrap', 'folders', 'picker', 'period', 'period-note']);
    assert.deepStrictEqual([...p.d.querySelectorAll('.folders .section')].map((h) => [h.dataset.section, h.textContent]), [['assigned', '›Assigned to me'], ['filed', '›Filed by me']]);
    for (const f of FOLDERS) {
      assert.deepStrictEqual([fhead(p, f).getAttribute('role'), fhead(p, f).tabIndex, fhead(p, f).getAttribute('aria-expanded')], ['button', 0, 'false']);
      assert.ok(!fhead(p, f).querySelector('.twisty').classList.contains('open'));
      assert.deepStrictEqual([flist(p, f).hidden, flist(p, f).children.length], [true, 0]);
      assert.deepStrictEqual([flist(p, f).getAttribute('role'), '›' + flist(p, f).getAttribute('aria-label')], ['tree', fhead(p, f).textContent]);
    }
  }
});

test('a folder opens and shuts by a click on its heading, or Enter or Space', () => {
  for (const f of FOLDERS) {
    const p = page(); p.send(fstate({}));
    const press = (key) => { const e = new p.w.KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }); fhead(p, f).dispatchEvent(e); return e.defaultPrevented; };
    fhead(p, f).click();
    assert.strictEqual(press('Enter'), true); assert.strictEqual(press(' '), true, 'Space would scroll the page'); assert.strictEqual(press('a'), false);
    assert.deepStrictEqual(p.posted.slice(1), Array(3).fill({ type: 'setFolder', name: f, open: true }));
    p.send(fstate({ [f]: fopen([fitem('DEMO-7')]) }));
    assert.strictEqual(fhead(p, f).getAttribute('aria-expanded'), 'true'); assert.ok(fhead(p, f).querySelector('.twisty').classList.contains('open'));
    assert.strictEqual(flist(p, f).hidden, false); assert.deepStrictEqual(frows(p, f), ['DEMO-7']);
    assert.strictEqual(flist(p, FOLDERS.find((x) => x !== f)).hidden, true, 'the other stays shut');
    fhead(p, f).click();
    assert.deepStrictEqual(p.posted.pop(), { type: 'setFolder', name: f, open: false });
    p.send(fstate({}));
    assert.strictEqual(fhead(p, f).getAttribute('aria-expanded'), 'false'); assert.ok(!fhead(p, f).querySelector('.twisty').classList.contains('open'));
    assert.deepStrictEqual([flist(p, f).hidden, flist(p, f).children.length], [true, 0]);
  }
});

test('a folder\'s rows are the tree\'s: its columns, whole keys, the key\'s colour, the marks; a click opens the ticket', () => {
  const p = page();
  const his = [fitem('OTH-12', { mine: true, owner: 'me', who: 'Ann', assignee: 'Ann Example', status: 'In Progress' }), fitem('DEMO-7', { mine: true, owner: 'me' })];
  const filed = [fitem('DEMO-8'), fitem('OTH-3', { owner: 'none', who: '-', assignee: null })];
  p.send(fstate({ assigned: fopen(his), filed: fopen(filed) }, { events: { 'DEMO-8': { mention: true, bold: true, newEpic: false } } }));
  const cells = (f) => [...flist(p, f).children].map((r) => inRow(r).map((c) => c.textContent));
  assert.deepStrictEqual(cells('assigned'), [['OTH-12', 'OTH-12 title', 'In Progress'], ['DEMO-7', 'DEMO-7 title', '']]);
  assert.deepStrictEqual(cells('filed'), [['DEMO-8', 'DEMO-8 title', ''], ['OTH-3', 'OTH-3 title', '']]);
  assert.deepStrictEqual([...p.d.querySelectorAll('.folders .col-key')].map((c) => c.className), ['me', 'me', 'other', 'none'].map((o) => 'col-key owner-' + o));
  assert.deepStrictEqual([...flist(p, 'filed').children].map((r) => r.className), ['row other bold pulse', 'row other']);
  assert.strictEqual(flist(p, 'filed').children[1].title, 'OTH-3 · Task\nOTH-3 title\nAssignee: Unassigned\nStatus: To Do');
  const n = p.posted.length;
  flist(p, 'assigned').children[0].querySelector('.col-summary').click(); flist(p, 'filed').children[1].click();
  assert.deepStrictEqual(p.posted.slice(n), [{ type: 'open', key: 'OTH-12' }, { type: 'open', key: 'OTH-3' }]);
  p.send(fstate({ assigned: fopen(his) }, { project: null, columns: ['summary', 'key'] }));
  assert.deepStrictEqual(cells('assigned'), [['OTH-12 title', 'OTH-12'], ['DEMO-7 title', 'DEMO-7']], 'the same with no project picked');
  assert.strictEqual(p.d.querySelector('.tree .empty').textContent, 'Pick a project');
});

test('a folder with more has a More row, which asks for its own folder\'s next ones and opens nothing', () => {
  for (const f of FOLDERS) {
    const p = page(); p.send(fstate({ assigned: fopen([fitem('DEMO-7')]), filed: fopen([fitem('DEMO-8')]), [f]: fopen([fitem('DEMO-9')], { more: true }) }));
    assert.strictEqual(p.d.querySelectorAll('.folders .row.more').length, 1);
    assert.strictEqual(flist(p, f).lastElementChild, fmore(p, f)); assert.strictEqual(fmore(p, f).textContent, 'More');
    fmore(p, f).click();
    assert.deepStrictEqual(p.posted.slice(1), [{ type: 'moreFolder', name: f }]);
    // on their way: the row he pressed says so, and can't be pressed again
    p.send(fstate({ [f]: fopen([fitem('DEMO-9')], { more: true, loading: true }) }));
    assert.deepStrictEqual([frows(p, f), fnotes(p, f), fmore(p, f)], [['DEMO-9'], ['Loading…'], null]);
    p.send(fstate({ [f]: fopen([fitem('DEMO-9')], { more: true }) }));
    assert.deepStrictEqual([frows(p, f), fnotes(p, f)], [['DEMO-9'], []]); assert.ok(fmore(p, f), 'they didn\'t come: he can ask again');
  }
});

test('an open folder with no rows says why: still loading, nothing there, or it couldn\'t load', () => {
  const p = page();
  const says = (o) => { p.send(fstate({ filed: fopen([], o) })); return fnotes(p, 'filed'); };
  assert.deepStrictEqual(says({ loading: true }), ['Loading…']);
  assert.deepStrictEqual(says({}), ['Nothing here']);
  assert.deepStrictEqual(says({ failed: true }), ['Couldn\'t load, retrying']);
  assert.deepStrictEqual(fnotes(p, 'assigned'), []);
  // a click on the words does nothing
  const errors = [], n = p.posted.length; p.w.addEventListener('error', (e) => { e.preventDefault(); errors.push(e.message); });
  flist(p, 'filed').querySelector('.empty').click();
  assert.deepStrictEqual([p.posted.length, errors], [n, []]);
});

test('the folders are away while the search box has text, so the results stay at the top, and back when it is emptied', () => {
  const p = page(); p.send(fstate({ filed: fopen([fitem('DEMO-8')]) }));
  const away = () => p.d.querySelector('.folders').hidden;
  assert.strictEqual(away(), false);
  search(p, ' '); assert.strictEqual(away(), false, 'a space alone looks for nothing');
  search(p, 'w'); assert.strictEqual(away(), true, 'from the first letter');
  p.send(fstate({ filed: fopen([fitem('DEMO-8')]) })); assert.strictEqual(away(), true, 'a new state doesn\'t bring them back');
  search(p, ''); assert.strictEqual(away(), false); assert.deepStrictEqual(frows(p, 'filed'), ['DEMO-8']);
  search(p, 'w'); p.d.querySelector('input.search').dispatchEvent(new p.w.KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
  assert.strictEqual(away(), false, 'Esc empties the box');
});

test('a state update keeps the keyboard\'s focus on a folder\'s heading', () => {
  const p = page(); p.send(fstate({}));
  fhead(p, 'filed').focus();
  p.send(fstate({ filed: fopen([], { loading: true }) })); p.send(fstate({ filed: fopen([fitem('DEMO-8')]) }));
  assert.strictEqual(p.d.activeElement, fhead(p, 'filed')); assert.strictEqual(p.d.activeElement.isConnected, true);
});

test('with the style sheet, a folder reaches the sidebar\'s edges, its arrow at the sidebar\'s 8 px and its rows under its name', () => {
  const p = page(), sheet = p.d.createElement('style'); sheet.textContent = CSS; p.d.head.append(sheet);
  p.send(fstate({ assigned: fopen([]), filed: fopen([fitem('DEMO-8')], { more: true }) }));
  const px = (e, prop) => parseFloat(p.w.getComputedStyle(e)[prop]);
  const box = p.d.querySelector('.folders'), edge = px(p.d.querySelector('.controls'), 'paddingLeft') + px(box, 'marginLeft');
  assert.deepStrictEqual([edge, px(box.parentNode, 'paddingRight') + px(box, 'marginRight')], [0, 0], 'the hover colour goes from side to side');
  for (const f of FOLDERS) {
    const tw = fhead(p, f).querySelector('.twisty'), arrow = edge + px(fhead(p, f), 'paddingLeft');
    const name = arrow + px(tw, 'width') + px(tw, 'marginRight') + px(fhead(p, f), 'gap');
    assert.strictEqual(arrow, 8);
    for (const r of flist(p, f).children) assert.strictEqual(edge + px(r, 'paddingLeft'), name, r.className);
  }
});

// ---- a row's button for the Claude chat of its ticket or page (note 224, "From a row of a side bar"; the button itself
// and its line: test/rowChat.test.js of the root)
/**
 * The buttons in `e`, each as [what it stands after, the row's own name in the page, what a click on it asks the host for].
 * A click on one does nothing else.
 */
const chatsIn = (p, e = p.d) => [...e.querySelectorAll('.rowchat')].map((b) => {
  const n = p.posted.length; b.click();
  const [{ type, row, ...item }, ...more] = p.posted.slice(n), after = b.previousElementSibling;
  assert.deepStrictEqual([type, more], ['claudeChat', []]);
  return [after ? after.className.split(' ')[0] : 'its words', row, item];
});
const chatWords = (p) => [...new Set([...p.d.querySelectorAll('.rowchat')].map((b) => b.title))];

test('each ticket has the button of its Claude chat, after its title: in Needs you, the folders, the path and the tree', () => {
  const p = page(), g = tree();
  Object.assign(g[0].nodes[0], { summary: 'Widget: launch' }); Object.assign(g[0].nodes[0].children[0], { summary: 'Widget: build it' });
  p.send(fstate({ filed: fopen([fitem('DEMO-8')], { more: true }) }, { mode: 'all', groups: g, needs: needs([nrow()]) }));
  drill(p, 'DEMO-1');
  assert.deepStrictEqual(chatsIn(p), [
    ['name', 'needs:ACME-412', { key: 'ACME-412', summary: 'Rotate the deploy keys' }],
    ['col-summary', 'filed:DEMO-8', { key: 'DEMO-8', summary: 'DEMO-8 title' }],
    ['name', 'path:DEMO-1', { key: 'DEMO-1', summary: 'Widget: launch' }],
    ['col-summary', 'tree:DEMO-2', { key: 'DEMO-2', summary: 'Widget: build it' }],   // its row leaves out "Widget:"
    ['col-summary', 'tree:DEMO-4', { key: 'DEMO-4', summary: 'Paint it' }]]);
  assert.deepStrictEqual(chatWords(p), ["Open this ticket's Claude chat"]);
  p.d.querySelector('.tree .col-summary').click();
  assert.deepStrictEqual(p.posted.at(-1), { type: 'open', key: 'DEMO-2' }, 'the rest of the row opens the ticket, as it did');
});

test('in a search too: a match under its path, a key typed that isn\'t in the tree, and what the site finds; with no title shown the button ends the row', () => {
  const p = page(); p.send(state({ mode: 'all', columns: ['key', 'status'], events: { 'DEMO-3': { newEpic: true } } }));
  search(p, 'flange');
  assert.deepStrictEqual(chatsIn(p), [['newmark', 'tree:DEMO-3', { key: 'DEMO-3', summary: 'Wire the flange' }]]);
  search(p, 'oth-7'); p.advance(400);
  p.send({ type: 'searchResults', id: sent(p, 'search').at(-1).id, items: [{ key: 'OTH-9', summary: 'Other work' }] });
  assert.deepStrictEqual(chatsIn(p), [['its words', 'open:OTH-7', { key: 'OTH-7' }], ['col-status', 'tree:OTH-9', { key: 'OTH-9', summary: 'Other work' }]]);
});

test('each page has it: in Needs you, Mentions, My pages, the space\'s pages and a search; a folder, other content and a blog post have none', () => {
  const p = page(), mention = (id, pageId, title, o) => ({ id, pageId, title, byName: 'Kim Lee', at: null, lit: true, ...o });
  p.send(cstate({ mentions: [mention('5001', '1001', 'Re: Handbook'), mention('1003', '1003', 'Re: the plan'), mention('7001', '7001', 'News', { blog: true }), mention('5002', null, 'Re: gone')],
    mine: { items: [{ id: '1003', title: 'Roadmap', spaceKey: 'DEMO' }], hasMore: true }, open: { mine: true, tree: true }, rootsHasMore: true },
  { needs: needs([nrow({ key: 'conf:1001', kind: 'conf', id: '1001', title: 'Handbook' })]) }));
  crow(p, '1002').querySelector('.twisty').click();   // the folder, with a whiteboard in it
  assert.deepStrictEqual(chatsIn(p), [
    ['name', 'needs:1001', { id: '1001', title: 'Handbook' }],
    ['col-title', 'mention:5001', { id: '1001', title: 'Handbook' }],   // a comment's own title is its page's after "Re: "
    ['col-title', 'mention:1003', { id: '1003', title: 'Re: the plan' }],   // this page's is its own
    ['col-title', 'my-page:1003', { id: '1003', title: 'Roadmap', space: 'DEMO' }],
    ['col-title', 'page:1001', { id: '1001', title: 'Handbook' }],
    ['col-title', 'page:1003', { id: '1003', title: 'Roadmap' }]]);
  assert.deepStrictEqual([!!crow(p, '1005'), chatWords(p)], [true, ["Open this page's Claude chat"]]);
  csearch(p, 'plan'); p.advance(400);
  p.send({ type: 'confSearchResults', id: sent(p, 'confSearch').at(-1).id, items: [{ id: '1099', title: 'Plan', spaceKey: 'OPS' }] });
  assert.deepStrictEqual(chatsIn(p).at(-1), ['col-title', 'result:1099', { id: '1099', title: 'Plan', space: 'OPS' }]);
});

test('a recent ticket or page has it: a click on it opens neither, and leaves the list as it is, where the line goes', async () => {
  for (const [side, item, asked] of [
    ['jira', jt('DEMO-9'), ['col-summary', 'recent:DEMO-9', { key: 'DEMO-9', summary: 'DEMO-9 title' }]],
    ['confluence', { id: '55', title: 'Plan', spaceKey: 'OPS', at: null }, ['col-title', 'recent:55', { id: '55', title: 'Plan', space: 'OPS' }]]]) {
    const r = recentP(side); r.box.focus(); r.reply({ items: [item] });
    const [row] = r.rowsOf(), list = row.parentNode;   // each side has a list of its own
    assert.deepStrictEqual([chatsIn(r.p, list), list.hidden], [[asked], false], side);
    r.p.send({ type: 'claudeChatNote', row: asked[1], text: 'here' });
    assert.strictEqual(row.nextElementSibling.textContent, 'here', side);
  }
});

test('what there is to say of a click stands under the row clicked, the path\'s too, and not under the same ticket\'s other one, also once drawn anew', async () => {
  const p = page(), text = 'Its chat is open in the works window.';
  const draw = () => p.send(state({ mode: 'all', needs: needs([nrow({ key: 'jira:DEMO-2', id: 'DEMO-2' })]) }));
  draw(); drill(p, 'DEMO-1');
  const over = () => { const n = p.d.querySelector('.rowchat-note'); return [n.textContent, n.previousElementSibling.className]; };
  for (const [row, is] of [['tree:DEMO-2', 'row other'], ['path:DEMO-1', 'crumbs'], ['needs:DEMO-2', 'row needs-row']]) {
    p.send({ type: 'claudeChatNote', row, text });
    assert.deepStrictEqual(over(), [text, is]);
    draw(); await null;
    assert.deepStrictEqual(over(), [text, is], 'drawn anew');
  }
});

test('Enter on a Needs you row\'s button is the button\'s: it doesn\'t open the ticket', () => {
  const p = page(); p.send(state({ needs: needs([nrow()]) })); const n = p.posted.length;
  const ev = pressIn(p, p.d.querySelector('.needs-row .rowchat'), 'Enter');
  assert.deepStrictEqual([p.posted.slice(n), ev.defaultPrevented], [[], false], 'the browser makes it the button\'s click');
});

test('the CSS: the path\'s button shows on its ticket hovered or with the focus in it, past the 8 px its title\'s background reaches', () => {
  assert.match(cssRule('.rowchat-on .crumbs .ticket:hover .rowchat, .rowchat-on .crumbs .ticket:focus-within .rowchat'), /display: inline-flex/);
  assert.match(cssRule('.crumbs .name'), /margin: -2px -8px -3px 2px/); assert.match(cssRule('.crumbs .rowchat'), /margin-left: 8px/);
});

test('signed out, nothing of the folders is left in the page', () => {
  const p = page(); p.send(fstate({ assigned: fopen([fitem('DEMO-7')]), filed: fopen([fitem('DEMO-8')], { more: true }) }));
  p.send(fstate({ assigned: fopen([], { loading: true }), filed: { open: false } }, { signedIn: false }));
  for (const f of FOLDERS) assert.strictEqual(flist(p, f).children.length, 0);
});
