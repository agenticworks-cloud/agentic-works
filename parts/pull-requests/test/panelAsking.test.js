'use strict';
// Asking for a review on the panel's page (design 530, "Asking for a review"): the icon, the names on the row and the line
// that opens under it, in jsdom with a clock and timers of the test's own.
const test = require('node:test'); const assert = require('node:assert');
const fs = require('fs'); const path = require('path');
const { JSDOM } = require('jsdom');

const media = (file) => fs.readFileSync(path.join(__dirname, '..', 'media', file), 'utf8');
const ROW_CHAT = media('rowChat.js'), SCRIPT = media('panel.js'), CSS = media('panel.css');
const U = (n) => `https://github.com/acme/widgets/pull/${n}`;
const MINA = { key: 'user:mina-dev', label: 'Mina Park', title: 'mina-dev' }, LEE = { key: 'user:lee', label: 'lee', title: 'lee' };
const KIM = { key: 'user:kim', label: 'Kim Doe', title: 'kim' }, OPS = { key: 'team:ops', label: 'Ops (team)', title: 'The team ops: everyone in it may be told' };

const broken = [];   // what the pages threw: an error in a listener goes no further than its window
test.afterEach(() => { assert.deepStrictEqual(broken.splice(0), []); });

function page({ touch = false } = {}) {
  const dom = new JSDOM('<!doctype html><body></body>', { runScripts: 'outside-only', pretendToBeVisual: true });
  const w = dom.window, d = w.document, posted = [], timers = new Map();
  w.addEventListener('error', (e) => { broken.push(e.message); });
  let t = 1000000, id = 0, view = Infinity;
  w.performance.now = () => t;
  w.setTimeout = (fn, ms) => { timers.set(++id, { fn, at: t + ms }); return id; };
  w.clearTimeout = (x) => { timers.delete(x); };
  w.matchMedia = (q) => ({ matches: touch && q === '(hover: none)' });
  // jsdom lays nothing out. Here the list's parts stand one under another, 20 high and 40 with an error; a row's words end at
  // the right edge, as they do in the page, and the line's begin at the left. With `view` the list is scrolled to its end.
  w.Element.prototype.getBoundingClientRect = function () {
    const parts = [...d.querySelector('.root').children], part = parts.find((c) => c.contains(this));
    const add = (list, of) => list.reduce((n, e) => n + of(e), 0);
    const high = (c) => (c.querySelector('.error') ? 40 : 20), wide = (e) => 10 * (e.textContent.length || 2);
    const words = [...part.querySelectorAll('span, input, button')].filter((e) => !e.children.length || e.tagName === 'BUTTON'), i = words.indexOf(this);
    const left = part === this || this.matches('.eye') ? 0 : part.matches('.row') ? 1000 - add(words.slice(i), wide) : 50 + add(words.slice(0, i), wide);
    return { left, top: add(parts.slice(0, parts.indexOf(part)), high) - Math.max(0, add(parts, high) - view) };
  };
  const scrolled = [], { focus } = w.HTMLElement.prototype;
  w.Element.prototype.scrollIntoView = function (o) { scrolled.push(`${this.className}, ${o && o.block}`); };
  w.HTMLElement.prototype.focus = function (o) { if (this.tagName !== 'INPUT' && !(o && o.preventScroll)) scrolled.push(this.className); focus.call(this, o); };
  w.acquireVsCodeApi = () => ({ postMessage: (m) => posted.push(JSON.parse(JSON.stringify(m))) });
  w.eval(ROW_CHAT); w.eval(SCRIPT);
  posted.length = 0;
  const send = (data) => w.dispatchEvent(new w.MessageEvent('message', { data }));
  const $ = (sel, n) => (n === undefined ? d : rowEl(n)).querySelector(sel);
  const rowEl = (n) => [...d.querySelectorAll('.row')].find((r) => r.dataset.url === U(n));
  const p = {
    w, d, posted, send, $, rowEl, scrolled,
    /** Time goes by, and what was to run by then runs. */
    pass: (ms) => { t += ms; for (const [k, v] of [...timers]) if (v.at <= t) { timers.delete(k); v.fn(); } },
    rows: (...rows) => send({ type: 'render', visible: true, notes: [], multiAccount: false, rows }),
    /** The list is this high from now on, and scrolled to its end. */
    view: (px) => { view = px; },
    /** What was posted since the last look. */
    said: () => posted.splice(0),
    /** A click of the mouse; `detail` is 2 for the second one of a double click, as the browser counts them. */
    click: (el, detail = 1) => el.dispatchEvent(new w.MouseEvent('click', { bubbles: true, cancelable: true, detail })),
    /** What has the keyboard, in a few words: "a link of row 1", "the box", "the list". */
    keyboard: () => {
      const a = d.activeElement, of = a.closest('.row');
      return a === d.body ? 'the list' : a.tagName === 'INPUT' ? 'the box' : `${a.className.replace('link ', '')}${of ? ` of ${of.dataset.url.split('/').pop()}` : ` ${a.textContent}`}`;
    },
    /** A key where the focus is, or on `at`; gives the event. */
    key: (key, at = d.activeElement || d.body, o = {}) => { const e = new w.KeyboardEvent('keydown', { key, bubbles: true, cancelable: true, ...o }); at.dispatchEvent(e); return e; },
    box: () => d.querySelector('.ask input'),
    type: (text) => { p.box().value = text; p.box().dispatchEvent(new w.Event('input', { bubbles: true })); },
    /** Opens the line under a row by its icon, with these names offered, and lets the moment without clicks go by. */
    open: (n, offered = []) => { p.click($('.askfor', n)); send({ type: 'askOffers', url: U(n), list: offered }); p.pass(400); p.said(); },
    /** Types, and gives the search's answer. */
    find: (text, list, o = {}) => { p.type(text); p.pass(250); const { n, url } = p.said().at(-1); send({ type: 'askFound', url, n, list, more: 0, error: null, ...o }); p.pass(400); },
    texts: (sel) => [...d.querySelectorAll(sel)].map((e) => e.textContent),
    /** The line's text as one reads it: names, words (in grey) and the box. */
    line: () => { const a = d.querySelector('.ask'); return a && [...a.querySelectorAll('.ask-label, .names > *, input')].map((e) => (e.tagName === 'INPUT' ? '[ ]' : e.matches('.said, .ask-label') ? `(${e.textContent})` : e.textContent)).join(' '); },
  };
  return p;
}
const row = (n, o) => ({
  url: U(n), ref: `acme/widgets#${n}`, title: `Change ${n}`, account: 'octo-dev', text: 'update branch', dot: 'red', actionKind: 'update', extraText: null,
  canAsk: true, asked: [], waits: false, askText: null, highlight: false, busy: false, busyText: null, error: null, hidden: false, ready: false, origin: [], ...o,
});
const needs = { text: 'needs human review', dot: 'dim', actionKind: 'ask' };
const waits = (...asked) => ({ ...needs, text: `waiting for ${asked[0].label}`, asked, waits: true });
/** A row's words, after its title and the button of its chat. */
const words = (el) => [...el.querySelectorAll('.line > *')].slice(5).map((e) => e.textContent || (e.classList.contains('askfor') ? '[+]' : '')).join(' ');

test('each row has the icon where he may ask, next to ↗, and none where he may not', () => {
  const p = page();
  p.rows(row(1), row(2, { canAsk: false }));
  assert.deepStrictEqual([words(p.rowEl(1)), words(p.rowEl(2))], ['update branch [+] ↗', 'update branch ↗']);
  const b = p.$('.askfor', 1);
  assert.deepStrictEqual([b.tagName, b.getAttribute('title'), b.getAttribute('aria-label'), b.getAttribute('aria-expanded')], ['BUTTON', 'Ask for a review', 'Ask for a review', 'false']);
  assert.strictEqual(b.querySelector('svg').getAttribute('stroke'), 'currentColor');
});

test('the icons are drawn whole: a person with a plus, an eye, and an eye with a slash', () => {
  const p = page(), eye = ['path d', 'circle cx cy r'];
  p.rows(row(1), row(2, { hidden: true }));
  p.click(p.$('.toggle-hidden'));
  const shapes = (b) => [...b.querySelectorAll('svg > *')].map((s) => `${s.tagName} ${s.getAttributeNames().join(' ')}`);
  assert.deepStrictEqual([p.$('.askfor', 1), p.$('.hide', 1), p.$('.unhide', 2)].map(shapes), [['circle cx cy r', 'path d'], eye, [...eye, 'line x1 y1 x2 y2']]);
});

test('the row says who is asked, each with a ✕ that takes the request back', () => {
  const p = page();
  p.rows(row(1, { asked: [MINA, LEE] }));
  assert.strictEqual(words(p.rowEl(1)), 'update branch askedMina Park✕lee✕ [+] ↗');
  const [first, second] = p.d.querySelectorAll('.who');
  assert.strictEqual(first.querySelector('.name').getAttribute('title'), 'mina-dev');
  const x = second.querySelector('button');
  assert.deepStrictEqual([x.getAttribute('title'), x.getAttribute('aria-label')], ['Take back the request to lee', 'Take back the request to lee']);
  p.click(x);
  assert.deepStrictEqual(p.said(), [{ type: 'takeBack', url: U(1), key: 'user:lee' }], 'and the line\'s own click does not open the PR\'s page');
});

test('of more than two, two are named, and a click names them all', () => {
  const p = page();
  p.rows(row(1, { asked: [MINA, LEE, KIM, OPS] }), row(2, { asked: [MINA, LEE, KIM], canAsk: false }));
  assert.strictEqual(words(p.rowEl(1)), 'update branch askedMina Park✕lee✕+2 [+] ↗');
  assert.strictEqual(words(p.rowEl(2)), 'update branch askedMina Parklee+1 ↗', 'no ✕ where he may not take one back');
  assert.deepStrictEqual([p.$('.more', 1).tagName, p.$('.more', 2).tagName], ['BUTTON', 'SPAN'], 'nor a line to open there');
  assert.deepStrictEqual([p.$('.more', 1).getAttribute('title'), p.$('.more', 2).getAttribute('title')], ['Kim Doe, Ops (team)', 'Kim Doe']);
  p.click(p.$('.more', 1));
  assert.strictEqual(words(p.rowEl(1)), 'update branch askedMina Park✕lee✕Kim Doe✕Ops (team)✕ [+] ↗');
  assert.ok(p.$('.ask'));
});

test('while GitHub is asked the row says so, and nothing can be taken back', () => {
  const p = page();
  p.rows(row(1, { asked: [LEE], askText: 'asking Mina Park…' }));
  assert.strictEqual(words(p.rowEl(1)), 'update branch askedlee asking Mina Park… [+] ↗');
});

test('a PR that waits only for a review: "waiting for" and the names, then its second link', () => {
  const p = page();
  p.rows(row(1, { ...waits(MINA, LEE), extraText: '2 findings' }));
  assert.strictEqual(words(p.rowEl(1)), 'waiting forMina Park✕lee✕ 2 findings [+] ↗');
  assert.strictEqual(p.$('.asked', 1).firstChild, p.$('.action', 1), 'the words go with the names, also where a narrow panel puts these under the row');
  p.click(p.$('.action', 1));
  assert.deepStrictEqual([p.said(), !!p.$('.ask')], [[{ type: 'askOffer', url: U(1) }], true], 'its link opens the line');
  // where he may not ask, its words name them, and the click is GitHub's as before
  p.rows(row(2, { ...waits(MINA), actionKind: 'open', canAsk: false }));
  assert.strictEqual(words(p.rowEl(2)), 'waiting for Mina Park ↗');
  p.pass(400);
  p.click(p.$('.action', 2));
  assert.deepStrictEqual(p.said(), [{ type: 'action', url: U(2) }]);
  // busy with something else, it says that, and who is asked
  p.rows(row(1, { ...waits(MINA), busy: true, busyText: 'updating…' }));
  assert.strictEqual(words(p.rowEl(1)), 'updating… askedMina Park✕ [+] ↗');
  assert.strictEqual(p.$('.action', 1).tagName, 'SPAN', 'and there is nothing to click');
  p.key('ArrowDown', p.d.body); p.key('Enter', p.d.body);
  assert.deepStrictEqual([p.said(), p.$('.ask')], [[], null], 'nor for Enter');
});

test('the icon opens a line right under its row, with whom he asked before and a box', () => {
  const p = page();
  p.rows(row(1), row(2));
  p.click(p.$('.askfor', 1));
  assert.deepStrictEqual(p.said(), [{ type: 'askOffer', url: U(1) }]);
  assert.strictEqual(p.rowEl(1).nextElementSibling, p.$('.ask'));
  assert.deepStrictEqual([p.$('.askfor', 1).getAttribute('aria-expanded'), p.$('.askfor', 2).getAttribute('aria-expanded')], ['true', 'false']);
  assert.ok(p.rowEl(1).classList.contains('selected') && !p.rowEl(2).classList.contains('selected'));
  assert.strictEqual(p.d.activeElement, p.box(), 'he can type at once');
  assert.deepStrictEqual([p.box().placeholder, p.box().type, p.box().maxLength], ['search a name or team…', 'text', 100]);
  assert.strictEqual(p.line(), '(Ask for a review:) [ ]');
  p.send({ type: 'askOffers', url: U(1), list: [MINA, LEE] });
  assert.strictEqual(p.line(), '(Ask for a review:) Mina Park lee [ ]');
  assert.strictEqual(p.$('.ask button').getAttribute('title'), 'mina-dev');
  assert.ok(p.scrolled.includes('ask, nearest'), 'a line under the last row in sight comes into sight');
  const line = p.$('.ask');
  assert.deepStrictEqual([line.getAttribute('role'), line.getAttribute('aria-label'), p.box().getAttribute('aria-label'), line.lastChild.getAttribute('aria-live')],
    ['group', 'Ask for a review', 'Search a name or team', 'polite'], 'what a screen reader is told');
  assert.deepStrictEqual([p.box().spellcheck, p.box().autocomplete], [false, 'off']);
  p.pass(400); p.said(); p.click(p.$('.ask-label')); p.click(line);
  assert.deepStrictEqual([p.said(), p.$('.ask')], [[], line], 'a click beside the names is for nothing');
});

test('"needs human review" opens the same line, not GitHub', () => {
  const p = page();
  p.rows(row(1, needs));
  p.click(p.$('.action', 1));
  assert.deepStrictEqual([p.said(), p.line()], [[{ type: 'askOffer', url: U(1) }], '(Ask for a review:) [ ]']);
});

test('five are offered at most, and none who is asked already, also when that comes later', () => {
  const p = page(), dev = (n) => ({ key: `user:dev-${n}`, label: `dev-${n}`, title: `dev-${n}` });
  p.rows(row(1, { asked: [MINA] }));
  p.open(1, [MINA, LEE, ...[1, 2, 3, 4, 5].map(dev)]);
  assert.strictEqual(p.line(), '(Ask for a review:) lee dev-1 dev-2 dev-3 dev-4 [ ]');
  p.rows(row(1, { asked: [MINA, LEE] }));
  assert.strictEqual(p.line(), '(Ask for a review:) dev-1 dev-2 dev-3 dev-4 dev-5 [ ]');
});

test('one click on a name asks, and the line closes', () => {
  const p = page();
  p.rows(row(1), row(2));
  p.open(1, [MINA, LEE]);
  p.type('ki');
  p.click(p.d.querySelectorAll('.ask button')[1]);
  assert.deepStrictEqual(p.said(), [{ type: 'ask', url: U(1), key: 'user:lee' }]);
  assert.strictEqual(p.$('.ask'), null);
  assert.strictEqual(p.$('.askfor', 1).getAttribute('aria-expanded'), 'false');
  p.pass(1000);
  assert.deepStrictEqual(p.said(), [], 'the search that was about to go is off');
  p.open(2, []);
  assert.deepStrictEqual([p.box().value, p.line()], ['', '(Ask for a review:) [ ]'], 'the next one starts empty');
});

test('the line closes by its icon, by Escape, and when its PR has left or can no longer be asked for; another row\'s icon moves it', () => {
  const p = page();
  const rows = [row(1), row(2)];
  p.rows(...rows);
  const opened = () => { const a = p.$('.ask'); return a && a.previousElementSibling.dataset.url; };
  p.open(1); p.click(p.$('.askfor', 1));
  assert.strictEqual(opened(), null, 'the icon again');
  p.pass(400);
  p.open(1);
  assert.strictEqual(p.key('Escape').defaultPrevented, true);
  assert.strictEqual(opened(), null, 'Escape in the box');
  p.pass(400);
  p.open(1); p.key('Escape', p.d.body);
  assert.strictEqual(opened(), null, 'Escape on the list');
  p.pass(400);
  p.open(1); p.open(2);
  assert.deepStrictEqual([opened(), p.d.querySelectorAll('.ask').length], [U(2), 1]);
  p.rows(row(1));
  assert.strictEqual(opened(), null, 'merged meanwhile');
  p.rows(...rows);
  assert.strictEqual(opened(), null, 'and it does not open again by itself');
  p.open(2); p.rows(row(1), row(2, { canAsk: false }));
  assert.strictEqual(opened(), null);
  p.rows(...rows); p.open(2); p.rows(row(1), row(2, { hidden: true }));
  assert.strictEqual(opened(), null, 'hidden by the eye');
});

test('opened on another row it starts anew there: nothing typed or found, in sight, and no click counts at once', () => {
  const p = page();
  p.rows(row(1), row(2));
  p.send({ type: 'askOffers', url: U(2), list: [LEE] });
  p.open(1, [LEE]);
  p.scrolled.length = 0;
  p.click(p.$('.askfor', 2)); p.said();
  assert.deepStrictEqual(p.scrolled, ['ask, nearest']);
  p.pass(399); p.click(p.$('.ask button'));
  assert.deepStrictEqual(p.said(), [], 'the name is the same, the PR is not');
  p.pass(1); p.click(p.$('.ask button'));
  assert.deepStrictEqual(p.said(), [{ type: 'ask', url: U(2), key: 'user:lee' }]);
  const laid = p.w.Element.prototype.getBoundingClientRect;
  p.open(1, [LEE]);
  p.w.Element.prototype.getBoundingClientRect = () => ({ left: 0, top: 0 });   // the list scrolled: the name comes to the same place
  p.rows(row(1), row(2)); p.pass(400);
  p.click(p.$('.askfor', 2)); p.said(); p.click(p.$('.ask button'));
  assert.deepStrictEqual(p.said(), [], 'nor there');
  p.w.Element.prototype.getBoundingClientRect = laid;
  p.key('Escape');
  p.open(1, [LEE]); p.find('mi', [MINA]); p.type('min');
  p.click(p.$('.askfor', 2)); p.said();
  assert.deepStrictEqual([p.box().value, p.line()], ['', '(Ask for a review:) lee [ ]']);
  p.pass(1000);
  assert.deepStrictEqual(p.said(), [], 'what was about to be looked for is not');
});

test('opened again where it is open, as from the PR\'s page, it keeps what is typed and found', () => {
  const p = page();
  p.rows(row(1, needs));
  p.open(1, [LEE]); p.find('mi', [MINA]);
  p.box().blur();
  p.send({ type: 'askOpen', url: U(1) }); p.said();
  assert.deepStrictEqual([p.box().value, p.line(), p.d.activeElement === p.box()], ['mi', '(Ask for a review:) lee [ ] Mina Park', true]);
  p.click(p.d.querySelectorAll('.ask button')[1]);
  assert.deepStrictEqual(p.said(), [{ type: 'ask', url: U(1), key: 'user:mina-dev' }], 'nothing has moved: a click counts at once');
});

test('the name on screen is always the one a click asks: whatever changes in the names, they are drawn anew', () => {
  const p = page(), other = { key: 'user:mina-2', label: 'Mina Park', title: 'mina-2' };
  const named = () => [...p.d.querySelectorAll('.ask button')].map((b) => `${b.textContent}: ${b.getAttribute('title')}`);
  p.rows(row(1));
  p.open(1);
  p.find('mi', [MINA]);
  p.find('min', [other]);
  assert.deepStrictEqual(named(), ['Mina Park: mina-2'], 'another person of the same name');
  p.find('mina', [other, LEE]);
  assert.deepStrictEqual(named(), ['Mina Park: mina-2', 'lee: lee']);
  p.find('mina p', [{ ...other, label: 'Mina Park (mina-2)' }, LEE]);
  assert.deepStrictEqual(named(), ['Mina Park (mina-2): mina-2', 'lee: lee'], 'the same one, said more fully');
  p.rows(row(1, { asked: [LEE] }));
  assert.strictEqual(p.line(), '(Ask for a review:) [ ] Mina Park (mina-2) (lee, asked)', 'asked meanwhile, elsewhere');
  // whom he asked before, read again, and of another repo
  p.type('');
  for (const r of [KIM, { ...KIM, label: 'Kim B. Doe' }, { key: 'user:kdoe', label: 'Kim B. Doe', title: 'kdoe' }]) {
    p.send({ type: 'askOffers', url: U(1), list: [r] });
    assert.deepStrictEqual(named(), [`${r.label}: ${r.title}`]);
  }
});

test('a round that draws the rows anew leaves the open line as it is: the words, the caret and the focus', () => {
  const p = page();
  p.rows(row(1), row(2), row(3));
  p.open(2, [MINA]);
  p.find('le', [LEE], { more: 3 });
  const box = p.box(), line = p.$('.ask'), names = [...p.d.querySelectorAll('.ask .names > *')];
  box.setSelectionRange(1, 1);
  let left = 0;
  box.addEventListener('blur', () => { left++; });
  p.scrolled.length = 0;
  p.rows(row(3), row(2, { text: 'conflicts' }), row(1));
  assert.strictEqual(p.box(), box);
  assert.deepStrictEqual([p.d.activeElement === box, left, box.value, box.selectionStart], [true, 0, 'le', 1]);
  assert.deepStrictEqual([...p.$('.root').children].map((e) => (e === line ? 'line' : e.dataset.url)), [U(3), U(2), 'line', U(1)]);
  const after = [...p.d.querySelectorAll('.ask .names > *')];
  assert.ok(after.length === 3 && after.every((e, i) => e === names[i]), 'the names are not drawn anew either: one may have the keyboard');
  assert.deepStrictEqual(p.scrolled, [], 'and he may have scrolled away');
  assert.strictEqual(p.$('.action', 2).textContent, 'conflicts');
});

test('the search goes a quarter of a second after the last key, and its answer is to the right of the box', () => {
  const p = page();
  p.rows(row(1));
  p.open(1, [LEE]);
  p.type('m'); p.pass(200); p.type(' @mi '); p.pass(249);
  assert.deepStrictEqual(p.said(), []);
  assert.strictEqual(p.line(), '(Ask for a review:) lee [ ] (searching…)');
  p.pass(1);
  const [ask] = p.said();
  assert.deepStrictEqual(ask, { type: 'askFind', url: U(1), text: 'mi', n: ask.n });
  p.scrolled.length = 0;
  p.send({ type: 'askFound', url: U(1), n: ask.n, list: [MINA, OPS], more: 23, error: null });
  assert.strictEqual(p.line(), '(Ask for a review:) lee [ ] Mina Park Ops (team) (+23 more)');
  assert.deepStrictEqual(p.scrolled, ['ask, nearest'], 'a longer line stays in sight');
  p.pass(400);
  p.click(p.d.querySelectorAll('.ask button')[2]);
  assert.deepStrictEqual(p.said(), [{ type: 'ask', url: U(1), key: 'team:ops' }]);
});

test('what the search says when there is nobody, when it failed, and of one who is asked', () => {
  const p = page();
  p.rows(row(1, { asked: [LEE, MINA] }));
  p.open(1);
  p.find('zz', []);
  assert.strictEqual(p.line(), '(Ask for a review:) [ ] (nobody found)');
  assert.strictEqual(p.$('.ask .bad'), null);
  p.find('mi', [], { error: 'Could not search: offline' });
  assert.strictEqual(p.line(), '(Ask for a review:) [ ] (Could not search: offline)');
  assert.ok(p.$('.ask .bad'));
  p.type('min');
  assert.deepStrictEqual([p.line(), p.$('.ask .bad')], ['(Ask for a review:) [ ] (searching…)', null], 'red no more once he looks again');
  p.find('mi', [MINA, KIM]);
  assert.strictEqual(p.line(), '(Ask for a review:) [ ] (Mina Park, asked) Kim Doe');
  assert.strictEqual(p.$('.ask .bad'), null);
});

test('an answer to what was typed before counts no more, nor one for another PR or for a line closed meanwhile', () => {
  const p = page();
  p.rows(row(1), row(2));
  p.open(1);
  p.type('mi'); p.pass(250);
  const [old] = p.said();
  const answer = (m, list) => p.send({ type: 'askFound', url: m.url, n: m.n, list, more: 0, error: null });
  p.type('le');
  answer(old, [MINA]);
  assert.strictEqual(p.line(), '(Ask for a review:) [ ] (searching…)', 'typed on before it came');
  p.pass(250);
  const [now] = p.said();
  assert.notStrictEqual(now.n, old.n);
  answer(old, [MINA]); answer({ ...now, url: U(2) }, [MINA]);
  assert.strictEqual(p.line(), '(Ask for a review:) [ ] (searching…)');
  answer(now, [LEE]);
  assert.strictEqual(p.line(), '(Ask for a review:) [ ] lee');
  p.type('ki'); p.pass(250);
  const [last] = p.said();
  p.key('Escape'); p.pass(400); p.open(1);
  answer(last, [KIM]);
  assert.strictEqual(p.line(), '(Ask for a review:) [ ]');
});

test('the names stay while the next ones are looked for; an emptied box has none', () => {
  const p = page();
  p.rows(row(1));
  p.open(1);
  p.find('mi', [MINA], { more: 3 });
  p.type('min');
  assert.strictEqual(p.line(), '(Ask for a review:) [ ] Mina Park (searching…)');
  for (const text of ['', '  ', ' @']) {
    p.type(text);
    assert.strictEqual(p.line(), '(Ask for a review:) [ ]', JSON.stringify(text));
    p.pass(1000);
    assert.deepStrictEqual(p.said(), [], 'nothing to look for');
  }
});

test('Enter in the box asks when just one is found', () => {
  const p = page();
  p.rows(row(1, { asked: [MINA] }));
  const enter = (list, o) => { p.open(1); if (list) p.find('mi', list, o); p.key('Enter', p.box()); const said = p.said().filter((m) => m.type !== 'askFind'); if (p.$('.ask')) { p.key('Escape'); } p.pass(400); return said; };
  assert.deepStrictEqual(enter([KIM]), [{ type: 'ask', url: U(1), key: 'user:kim' }]);
  assert.deepStrictEqual(enter([MINA, KIM]), [], 'the other one is asked already, but he may have meant her');
  assert.deepStrictEqual(enter([KIM, LEE]), []);
  assert.deepStrictEqual(enter([KIM], { more: 1 }), [], 'there is one more than is shown');
  assert.deepStrictEqual(enter([MINA]), []);
  assert.deepStrictEqual(enter([]), []);
  assert.deepStrictEqual(enter(null), [], 'nothing typed');
  // while the search for what is typed now has not answered, the names there are another search's
  p.open(1, [LEE]); p.find('mi', [KIM]); p.type('mik'); p.pass(300); p.key('Enter', p.box());
  assert.deepStrictEqual(p.said().filter((m) => m.type === 'ask'), []);
  // Enter that ends a word being composed (Korean, Japanese) is not one; Safari says so by the key's number
  p.find('kim', [KIM]);
  for (const composing of [{ isComposing: true }, { keyCode: 229 }]) {
    p.key('Enter', p.box(), composing);
    assert.deepStrictEqual(p.said(), [], JSON.stringify(composing));
  }
});

test('an Enter too many does nothing: the keyboard is back on the row\'s icon, not on the list', () => {
  const p = page();
  p.rows(row(1), row(2));
  p.open(1); p.find('mi', [MINA]);
  assert.strictEqual(p.key('Enter').defaultPrevented, true, 'or the same press would go on to the icon, as a click');
  assert.strictEqual(p.keyboard(), 'askfor of 1');
  p.pass(399);
  assert.strictEqual(p.key('Enter').defaultPrevented, true, 'a second one');
  p.rows(row(1, { askText: 'asking Mina Park…' }), row(2));
  assert.strictEqual(p.keyboard(), 'askfor of 1', 'there it stays when the row is drawn anew');
  p.pass(1000);
  assert.strictEqual(p.key('Enter', undefined, { repeat: true }).defaultPrevented, true, 'one held down');
  assert.strictEqual(p.key('Enter').defaultPrevented, false, 'then it is the icon\'s own click');
  assert.deepStrictEqual(p.said(), [{ type: 'ask', url: U(1), key: 'user:mina-dev' }]);
  // asked with the mouse, the keyboard on the list
  p.open(1, [LEE]); p.box().blur();
  p.click(p.$('.ask button')); p.said();
  assert.strictEqual(p.keyboard(), 'the list');
  p.pass(399); p.key('Enter');
  assert.deepStrictEqual(p.said(), []);
  p.pass(1); p.key('Enter');
  assert.deepStrictEqual(p.said(), [{ type: 'action', url: U(1) }], 'the selected row\'s, as ever');
  p.key('Enter', undefined, { repeat: true });
  assert.deepStrictEqual(p.said(), [], 'and one held down runs it once');
});

test('Escape and a click on a name bring the keyboard back to the icon as well', () => {
  const p = page();
  p.rows(row(1), row(2));
  p.open(1, [MINA]); p.key('Escape'); p.pass(400);
  assert.strictEqual(p.keyboard(), 'askfor of 1');
  p.open(2, [MINA]); p.$('.ask button').focus(); p.click(p.$('.ask button'));
  assert.strictEqual(p.keyboard(), 'askfor of 2');
  // an editor has the keyboard by now: it is left there
  p.open(2); p.d.hasFocus = () => false; p.key('Escape');
  assert.strictEqual(p.keyboard(), 'the list');
});

test('closed by a round, the line leaves no row selected: what he types on runs nothing', () => {
  const p = page();
  p.rows(row(1), row(2));
  p.open(1); p.type('m');
  p.rows(row(1, { canAsk: false }), row(2));
  p.pass(1000);
  for (const key of ['o', 'h', 'r', 'Enter']) p.key(key);
  assert.deepStrictEqual([p.said(), p.$('.ask'), p.d.querySelectorAll('.selected').length], [[], null, 0]);
});

test('a name keeps the keyboard when the names are drawn anew; one that has gone leaves it on the icon', () => {
  const p = page(), name = (label) => [...p.d.querySelectorAll('.ask button')].find((b) => b.textContent === label);
  p.rows(row(1));
  p.open(1, [LEE]); p.find('mi', [MINA, KIM]);
  name('Kim Doe').focus();
  p.type('mim');
  assert.strictEqual(p.keyboard(), 'name Kim Doe', '"searching…" came after it');
  p.pass(250);
  const [{ n }] = p.said();
  p.send({ type: 'askFound', url: U(1), n, list: [KIM, MINA], more: 0, error: null });
  assert.strictEqual(p.keyboard(), 'name Kim Doe', 'and it is in another place');
  p.rows(row(1, { asked: [KIM] }));   // asked elsewhere
  assert.strictEqual(p.keyboard(), 'askfor of 1');
  p.pass(400); p.said();
  name('lee').focus();
  p.send({ type: 'askOffers', url: U(1), list: [] });
  assert.strictEqual(p.keyboard(), 'askfor of 1');
  // offered and found, two people of the same name
  p.key('Escape'); p.pass(400); p.open(1, [MINA]); p.find('mi', [{ ...MINA, key: 'user:mina-2', title: 'mina-2' }]);
  p.d.querySelectorAll('.ask button')[1].focus();
  p.type('min');
  assert.strictEqual(p.d.activeElement.getAttribute('title'), 'mina-2');
});

test('so does a ✕, and "waiting for" once nobody is asked', () => {
  const p = page();
  p.rows(row(1, { asked: [LEE, MINA] }), row(2, waits(LEE)));
  p.d.querySelectorAll('.back')[1].focus();
  p.rows(row(1, { asked: [LEE, MINA] }), row(2, waits(LEE)));
  assert.strictEqual(p.d.activeElement.getAttribute('title'), 'Take back the request to Mina Park', 'on the same one, not on the first');
  p.rows(row(1, { asked: [LEE, MINA], askText: 'taking back the request…' }), row(2, waits(LEE)));
  assert.strictEqual(p.keyboard(), 'askfor of 1');
  p.$('.action', 2).focus();
  p.rows(row(1), row(2, needs));
  assert.strictEqual(p.keyboard(), 'askfor of 2');
});

test('a round leaves the keyboard on the link it is on, and never takes it from elsewhere', () => {
  const p = page();
  p.rows(row(1), row(2));
  p.$('.open', 2).focus();
  p.scrolled.length = 0;
  p.rows(row(2), row(1));
  assert.deepStrictEqual([p.keyboard(), p.scrolled], ['open of 2', []], 'and the list where he has scrolled it');
  p.d.hasFocus = () => false;
  p.rows(row(1), row(2));
  assert.strictEqual(p.keyboard(), 'the list', 'an editor may have it by now');
  delete p.d.hasFocus;
  p.$('.action', 1).focus();
  p.rows(row(1, { busy: true, busyText: 'updating…' }), row(2));
  assert.strictEqual(p.keyboard(), 'the list', 'a link that has gone and has to do with no review');
});

test('the arrows take the keyboard off a link: Enter is for the row they select', () => {
  const p = page();
  p.rows(row(1), row(2));
  p.$('.open', 2).focus();
  p.key('ArrowDown'); p.key('Enter');
  assert.deepStrictEqual([p.said(), p.keyboard()], [[{ type: 'action', url: U(1) }], 'the list']);
});

test('a click counts only when what it is on has been there for a moment', () => {
  const p = page();
  p.rows(row(1), row(2));
  p.click(p.$('.askfor', 1)); p.said();
  p.send({ type: 'askOffers', url: U(1), list: [MINA] });
  p.pass(200); p.rows(row(1), row(2));   // a round in between, which moves nothing
  p.pass(199); p.click(p.$('.ask button'));
  assert.deepStrictEqual(p.said(), [], 'the name came just before the click');
  p.pass(1); p.type('le'); p.pass(250);
  const [{ n }] = p.said();
  p.send({ type: 'askFound', url: U(1), n, list: [LEE], more: 0, error: null });
  p.pass(399); p.click(p.d.querySelectorAll('.ask button')[1]); p.key('Enter', p.box());
  assert.deepStrictEqual(p.said(), [], 'nor does Enter before the name could be read');
  p.pass(1); p.click(p.d.querySelectorAll('.ask button')[1]);
  assert.deepStrictEqual(p.said(), [{ type: 'ask', url: U(1), key: 'user:lee' }]);
  // the line has closed: the next row stands where the name was
  p.pass(399); p.click(p.$('.action', 2)); p.click(p.rowEl(2));
  assert.deepStrictEqual(p.said(), []);
  p.pass(1); p.click(p.$('.action', 2));
  assert.deepStrictEqual(p.said(), [{ type: 'action', url: U(2) }]);
});

test('what stands where it stood takes a click at once, whatever has moved around it', () => {
  const p = page();
  p.rows(row(1), row(2), row(3));
  p.click(p.$('.action', 3));
  assert.deepStrictEqual(p.said(), [{ type: 'action', url: U(3) }], 'the first rows of all, too: nothing was there before them');
  p.open(2, [MINA]);
  p.rows(row(1), row(2), row(3));   // a round that changes nothing
  p.click(p.$('.ask button'));
  assert.deepStrictEqual(p.said(), [{ type: 'ask', url: U(2), key: 'user:mina-dev' }]);
  p.click(p.$('.action', 1)); p.click(p.$('.askfor', 2));
  assert.deepStrictEqual([p.said(), !!p.$('.ask')], [[{ type: 'action', url: U(1) }, { type: 'askOffer', url: U(2) }], true]);
});

test('where a ✕ was, another person\'s takes no click for a moment', () => {
  const p = page(), back = (label) => [...p.d.querySelectorAll('.back')].find((b) => b.getAttribute('aria-label').endsWith(` to ${label}`));
  const place = (label) => { const { left, top } = back(label).getBoundingClientRect(); return [left, top]; };
  p.rows(row(1, { asked: [MINA, LEE] }));
  const was = place('lee');
  p.click(back('lee'));
  p.rows(row(1, { asked: [MINA, LEE], askText: 'taking back the request…' }));
  p.pass(500);
  p.rows(row(1, { asked: [MINA] }));
  assert.deepStrictEqual(place('Mina Park'), was, 'the names end at the right');
  p.pass(399); p.click(back('Mina Park'));
  assert.deepStrictEqual(p.said(), [{ type: 'takeBack', url: U(1), key: 'user:lee' }]);
  p.pass(1); p.click(back('Mina Park'));
  assert.deepStrictEqual(p.said(), [{ type: 'takeBack', url: U(1), key: 'user:mina-dev' }]);
});

test('nor does what a round has moved, or changed in its place', () => {
  const p = page(), lee = row(1, { asked: [LEE] }), mina = row(2, { asked: [MINA] });
  /** These rows, then those, and at once a click on this. */
  const click = (rows, then, n, sel) => { p.rows(...rows); p.pass(400); p.said(); p.rows(...then); p.click(sel ? p.$(sel, n) : p.rowEl(n)); return p.said(); };
  for (const sel of ['.back', '.action', '.open', null]) assert.deepStrictEqual(click([lee, mina], [mina, lee], 2, sel), [], `the rows change places: ${sel}`);
  assert.deepStrictEqual(click([lee, mina], [row(1, { asked: [LEE], error: 'Not Found' }), mina], 2, '.back'), [], 'an error above it');
  assert.deepStrictEqual(click([row(1, { asked: [MINA, LEE] })], [row(1, { asked: [MINA] })], 1, '.back'), [], 'lee has reviewed: Mina\'s ✕ is where his was');
  assert.deepStrictEqual(click([row(1)], [row(1, { text: 'merge: squash', actionKind: 'merge' })], 1, '.action'), [], 'another link, as long as the one it was');
  assert.deepStrictEqual(click([row(1)], [row(1)], 1, '.action'), [{ type: 'action', url: U(1) }], 'the same');
  assert.deepStrictEqual(click([row(1)], [row(1, { highlight: true, ready: true })], 1), [{ type: 'pull', url: U(1) }], 'the row, only its colour changed');
  // the line, moved down by a row more above it
  p.open(1, [MINA]);
  p.rows(row(2), row(1)); p.click(p.$('.ask button'));
  assert.deepStrictEqual(p.said(), []);
  // another person of the same name, found where the first was
  p.find('mi', [LEE]); p.type('min'); p.pass(250);
  const [{ n, url }] = p.said();
  p.pass(400);
  p.send({ type: 'askFound', url, n, list: [{ ...LEE, key: 'user:lee-2', title: 'lee-2' }], more: 0, error: null });
  p.click(p.d.querySelectorAll('.ask button')[1]);
  assert.deepStrictEqual(p.said(), []);
});

// The line that says where a PR's Claude chat is, after a click on the button of its row (note 224)
const chatLine = (n) => ({ type: 'claudeChatNote', row: U(n), text: 'Its chat is open in the acme window.' });

test("nor does what the line on a PR's chat has moved as it comes", () => {
  const p = page();
  p.rows(row(1), row(2)); p.pass(400); p.send(chatLine(1));
  p.pass(399); p.click(p.$('.action', 2));
  assert.deepStrictEqual(p.said(), []);
});

test('the click that takes that line away counts, and what moves up then takes none for a moment; a round moves nothing', () => {
  const p = page(), update = [{ type: 'action', url: U(2) }];
  p.rows(row(1), row(2)); p.pass(400); p.send(chatLine(1)); p.pass(400);
  p.rows(row(1), row(2));
  p.click(p.$('.action', 2));
  assert.deepStrictEqual(p.said(), update);
  p.pass(0);
  assert.strictEqual(p.$('.rowchat-note'), null);
  p.click(p.$('.action', 2));
  assert.deepStrictEqual(p.said(), []);
  p.pass(400); p.click(p.$('.action', 2));
  assert.deepStrictEqual(p.said(), update);
});

test('that line stands right under its row, over the open one to ask on', () => {
  const p = page();
  p.rows(row(1), row(2)); p.open(1, [MINA]); p.send(chatLine(1));
  const lines = () => [...p.d.querySelector('.root').children].map((e) => e.className.split(' ')[0]);
  assert.deepStrictEqual(lines(), ['row', 'rowchat-note', 'ask', 'row']);
  p.rows(row(1), row(2));
  assert.deepStrictEqual(lines(), ['row', 'rowchat-note', 'ask', 'row']);
});

test('nor in a list that is scrolled to its end, when a row under it has left', () => {
  const p = page();
  p.rows(row(1), row(2), row(3), row(4));
  p.view(60);
  p.open(3, [MINA]);
  p.rows(row(1), row(2), row(3));
  p.click(p.$('.ask button')); p.click(p.$('.action', 2));
  assert.deepStrictEqual(p.said(), [], 'the line is where it was in the list, not in the window');
});

test('the second one of a double click never counts', () => {
  const p = page();
  const rows = (o) => p.rows(row(1, { asked: [LEE], ...o }), row(2));
  rows();
  p.click(p.$('.askfor', 1)); p.pass(450); p.click(p.$('.askfor', 1), 2);
  assert.ok(p.$('.ask'), 'on the icon: the line stays open');
  p.key('Escape'); p.said();
  p.click(p.$('.back', 1)); rows({ askText: 'taking back the request…' });
  p.pass(120); p.click(p.$('.title', 1), 2);
  assert.deepStrictEqual(p.said(), [{ type: 'takeBack', url: U(1), key: 'user:lee' }], 'on a ✕, where the row is then: its page does not open');
  p.click(p.$('.title', 1)); p.click(p.$('.title', 1), 2); p.click(p.$('.title', 1), 3);
  assert.deepStrictEqual(p.said(), [{ type: 'pull', url: U(1) }]);
});

test('the eye takes every click: what it hides, "Show 1 hidden" brings back', () => {
  const p = page();
  p.rows(row(1), row(2), row(3));
  p.click(p.$('.hide', 1));
  p.rows(row(1, { hidden: true }), row(2), row(3));
  p.pass(200); p.click(p.$('.hide', 2), 2);
  assert.deepStrictEqual(p.said(), [{ type: 'hide', url: U(1) }, { type: 'hide', url: U(2) }], 'one after the other, in the same place');
});

test('what is typed in the line is not the list\'s keys', () => {
  const p = page();
  p.rows(row(1), row(2));
  p.open(1, [MINA]);
  p.find('le', [LEE]);   // one name found: Enter in the box asks it, and no other key
  for (const at of [p.box(), p.$('.ask button')]) {
    for (const key of ['o', 'h', 'r', 'ArrowDown', 'ArrowUp']) assert.strictEqual(p.key(key, at).defaultPrevented, false, key);
  }
  p.key('Enter', p.$('.ask button'));   // on a name that has the keyboard it is that name's click
  assert.deepStrictEqual(p.said(), []);
  assert.ok(p.rowEl(1).classList.contains('selected'));
});

test('while the line is open, what he types goes to its box, wherever the keyboard is', () => {
  const p = page({ touch: true });   // a tablet with a keyboard: the box waits for a tap, and h would hide the PR
  p.rows(row(1), row(2));
  p.open(1, [MINA]);
  assert.strictEqual(p.keyboard(), 'the list');
  assert.deepStrictEqual([p.key('h').defaultPrevented, p.keyboard()], [false, 'the box'], 'the letter lands there');
  p.box().blur();
  assert.deepStrictEqual([p.key('Enter').defaultPrevented, p.keyboard()], [true, 'the box'], 'nothing is found yet');
  const name = p.$('.ask button');
  for (const key of ['Enter', ' ', 'Tab', 'ArrowDown']) {
    name.focus();
    assert.deepStrictEqual([p.key(key).defaultPrevented, p.keyboard()], [false, 'name Mina Park'], `"${key}" on a name is that name's`);
  }
  p.key('k');
  assert.strictEqual(p.keyboard(), 'the box', 'another letter');
  assert.deepStrictEqual(p.said(), []);
  // with another row selected, the keys are the list's
  p.box().blur(); p.key('ArrowDown'); p.key('h');
  assert.deepStrictEqual([p.said(), p.keyboard()], [[{ type: 'hide', url: U(2) }], 'the list']);
});

test('r on the selected row opens the line, and so does Enter on one that needs a review', () => {
  const p = page();
  p.rows(row(1), row(2, needs), row(3, { canAsk: false }), row(4, { text: 'CI running', actionKind: null }));
  p.key('r', p.d.body);
  assert.strictEqual(p.$('.ask'), null, 'no row is selected');
  p.key('ArrowDown', p.d.body);
  for (const held of ['ctrlKey', 'metaKey', 'altKey']) assert.deepStrictEqual([p.key('r', p.d.body, { [held]: true }).defaultPrevented, p.$('.ask')], [false, null], held);
  assert.strictEqual(p.key('Escape', p.d.body).defaultPrevented, false, 'nor is Escape taken with no line open');
  assert.strictEqual(p.key('r', p.d.body).defaultPrevented, true, 'the letter does not land in the box');
  assert.strictEqual(p.$('.ask').previousElementSibling, p.rowEl(1));
  p.key('ArrowDown', p.d.body); p.key('r', p.d.body);
  assert.strictEqual(p.$('.ask').previousElementSibling, p.rowEl(2), 'another row selected: the line moves there');
  p.key('Escape'); p.key('ArrowUp'); p.pass(400); p.key('ArrowDown'); p.key('Enter');
  assert.strictEqual(p.$('.ask').previousElementSibling, p.rowEl(2));
  p.key('Escape'); p.key('ArrowDown'); p.key('r');
  assert.strictEqual(p.$('.ask'), null, 'he may not ask there');
  p.key('ArrowDown'); p.pass(400); p.key('Enter');
  assert.strictEqual(p.$('.ask'), null, 'nothing to do on that one');
  assert.deepStrictEqual(p.said().filter((m) => m.type !== 'askOffer'), []);
});

test('the pointer on the icon or on "needs human review" has whom to offer looked up, until it is there', () => {
  const p = page();
  const over = (el) => el.dispatchEvent(new p.w.MouseEvent('mouseenter'));
  p.rows(row(1), row(2, needs));
  over(p.$('.askfor', 1)); over(p.$('.action', 1)); over(p.$('.action', 2));
  assert.deepStrictEqual(p.said(), [{ type: 'askOffer', url: U(1) }, { type: 'askOffer', url: U(2) }]);
  p.send({ type: 'askOffers', url: U(1), list: [MINA] });
  over(p.$('.askfor', 1));
  assert.deepStrictEqual(p.said(), []);
  p.click(p.$('.askfor', 1));
  assert.strictEqual(p.line(), '(Ask for a review:) Mina Park [ ]', 'there as the line opens');
});

test('the host opens the line for a click made elsewhere, on a hidden PR too', () => {
  const p = page();
  p.rows(row(1), row(2, { hidden: true }), row(3, { canAsk: false }));
  p.send({ type: 'askOpen', url: U(1) });
  assert.strictEqual(p.$('.ask').previousElementSibling, p.rowEl(1));
  assert.strictEqual(p.rowEl(2), undefined, 'the hidden ones stay hidden');
  p.send({ type: 'askOpen', url: U(2) });
  assert.strictEqual(p.$('.ask').previousElementSibling, p.rowEl(2), 'the hidden ones are shown');
  p.key('Escape');
  for (const n of [3, 9]) p.send({ type: 'askOpen', url: U(n) });
  assert.strictEqual(p.$('.ask'), null, 'not there, or not his to ask');
});

test('on a touch screen the box waits for a tap: no keyboard comes up by itself', () => {
  const p = page({ touch: true });
  p.rows(row(1));
  p.open(1, [MINA]);
  assert.notStrictEqual(p.d.activeElement, p.box());
  p.click(p.$('.ask button'));
  assert.deepStrictEqual(p.said(), [{ type: 'ask', url: U(1), key: 'user:mina-dev' }]);
});

test('names are text, and an older host\'s rows are drawn as before', () => {
  const p = page(), odd = { key: 'user:x', label: '<img src=x onerror=alert(1)>', title: 'x' };
  p.rows(row(1, { asked: [odd] }));
  p.open(1, [{ ...odd, key: 'user:y' }]);
  assert.strictEqual(p.$('img'), null);
  assert.deepStrictEqual([p.$('.who .name').textContent, p.$('.ask button').textContent], [odd.label, odd.label]);
  const { canAsk, asked, waits: w, askText, ...old } = row(1);
  p.rows(old);
  assert.deepStrictEqual([words(p.rowEl(1)), p.$('.ask')], ['update branch ↗', null]);
  p.send(null);   // not the host's
  p.send({ type: 'render' });
  assert.deepStrictEqual(p.texts('.root > *'), ['No open pull requests.']);
});

test('CSS: a long name is cut short, never its ✕; in a side bar the names go under the row; the box is VS Code\'s; nothing waits for a pointer', () => {
  assert.match(CSS, /\.who \.name\s*\{[^}]*text-overflow:\s*ellipsis/);
  assert.match(CSS, /\.back\s*\{[^}]*flex:\s*none/);
  assert.match(CSS, /@media \(max-width: 600px\) \{ \.row \.line \{[^}]*flex-wrap: wrap[^}]*\} \.asked \{ order: 1; flex-basis: 100%; \} \}/);
  assert.match(CSS, /\.ask input\s*\{[^}]*var\(--vscode-input-background\)/);
  assert.ok(!/:hover[^{]*\.(askfor|back|ask)\b/.test(CSS));
});

test('each of its styles is for something the page draws', () => {
  const own = CSS.slice(CSS.indexOf('/* Asking for a review'), CSS.indexOf('.toggle-hidden')).replace(/\/\*[\s\S]*?\*\//g, '');
  const styled = [...own.matchAll(/([^{}]+)\{/g)].flatMap((m) => m[1].split(',')).map((s) => s.trim().replace('::placeholder', '')).filter((s) => !s.startsWith('@'));
  assert.ok(styled.includes('.who .name') && styled.includes('.ask .bad'));
  const p = page(), left = new Set(styled), more = row(2, { asked: [MINA, LEE, KIM], extraText: '2 findings' });
  const look = () => { for (const s of left) if (p.d.querySelector(s)) left.delete(s); };
  p.rows(row(1, { asked: [MINA] }), more);
  p.open(1, [KIM]); look();
  p.find('x', [], { error: 'Could not search: offline' }); look();
  p.rows(row(1, { asked: [MINA], askText: 'asking Kim Doe…' }), more); look();
  assert.deepStrictEqual([...left], []);
});
