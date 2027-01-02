'use strict';
// The button on a side bar's row that opens the row's item in its Claude chat (note 224, "From a row of a side bar"):
// media/rowChat.js and rowChat.css, the same in each part whose side bar has it, here in a DOM (jsdom from parts/agents)
// with rows made up. Each part's own tests have its rows, and what its host does with a click; the Repos side bar's own
// are at the end here, as that part's tests have no DOM.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.join(__dirname, '..');
const { JSDOM } = require(require.resolve('jsdom', { paths: [path.join(ROOT, 'parts', 'agents')] }));
const { SPLASH, CUBE } = require('./chatIconOffer');
const PARTS = ['teams', 'email', 'jira', 'pull-requests', 'repos'];
const read = (part, file) => fs.readFileSync(path.join(ROOT, 'parts', part, 'media', file), 'utf8');
const SCRIPT = read('teams', 'rowChat.js'), CSS = read('teams', 'rowChat.css');

test('each part whose side bar has the button has the same two files, byte for byte', () => {
  for (const file of ['rowChat.js', 'rowChat.css']) {
    for (const part of PARTS) assert.ok(read(part, file) === read('teams', file), `${part}: ${file}`);
  }
});

const uncaught = [];   // what a page's own callbacks threw: jsdom only says so, and a browser would go on without the rest
test.afterEach(() => assert.deepStrictEqual(uncaught.splice(0), []));

/** A side bar's page with a row for each of `names`; `draw(names)` draws them anew, as each word of a host's does. */
function page(names = ['ana', 'ben'], { theme = 'vscode-dark', ...own } = {}) {
  const css = CSS.replace(/:hover/g, '.hover');   // jsdom has no pointer: a class says where it is
  const { window: w } = new JSDOM(`<!doctype html><style>${css}</style><body class="${theme}"><div class="list"></div></body>`, { runScripts: 'outside-only' });
  const d = w.document, posted = [], rowClicks = [], rowKeys = [], images = [];
  w.Image = function Image() { images.push(this); };   // jsdom loads none; a test says which can't be drawn
  w.addEventListener('error', (e) => { e.preventDefault(); uncaught.push(String(e.error)); });
  // as in a browser: the page has the keyboard until a test says otherwise, and what isn't shown can't be given it
  const { focus } = w.HTMLElement.prototype, how = [];
  d.hasFocus = () => true;
  w.HTMLElement.prototype.focus = function (o) { if (w.getComputedStyle(this).display !== 'none') { how.push({ ...o }); focus.call(this, o); } };
  w.eval(SCRIPT);
  const chat = w.rowChat({ d, post: (m) => posted.push(JSON.parse(JSON.stringify(m))), ...own });
  const list = d.querySelector('.list');
  const draw = (them) => list.replaceChildren(...them.map((name) => {
    const row = d.createElement('div'); row.className = 'row'; row.id = name; row.tabIndex = 0;
    row.append(d.createElement('span'), chat.button(`Open ${name}'s Claude chat`, `list:${name}`, { item: name }));
    row.addEventListener('click', () => rowClicks.push(name)); row.addEventListener('keydown', () => rowKeys.push(name));
    return row;
  }));
  draw(names);
  const button = (name) => d.querySelector(`#${name} button`);
  const click = (n, detail = 1) => n.dispatchEvent(new w.MouseEvent('click', { bubbles: true, cancelable: true, detail }));
  const key = (n, k) => n.dispatchEvent(new w.KeyboardEvent('keydown', { key: k, bubbles: true, cancelable: true }));
  const shown = (n) => w.getComputedStyle(n).display !== 'none';
  /** What of the button is drawn on the selected row, and null where the button isn't. */
  const drawn = (name = 'ana') => {
    d.querySelector(`#${name}`).classList.add('selected');
    return shown(button(name)) ? [...button(name).children].filter(shown).map((x) => x.className) : null;
  };
  const under = () => [...list.children].map((x) => x.id || x.textContent);
  /** What has the keyboard: a row's button by its row's name in the page, a row by its id. */
  const on = () => { const a = d.activeElement; return a.dataset.row || a.id || a.localName; };
  return { w, d, chat, posted, rowClicks, rowKeys, images, draw, button, click, key, shown, drawn, under, on, how, list };
}
const ON = (icon = CUBE) => ({ type: 'claudeChatIcon', on: true, icon });
const OFF = { type: 'claudeChatIcon', on: false, icon: null };
const note = (name, text) => ({ type: 'claudeChatNote', row: `list:${name}`, text });

test("a row's button is a button with its words, and shows while the Agents part is there", () => {
  const p = page(), b = p.button('ana');
  assert.deepStrictEqual([b.type, b.className, b.title, b.getAttribute('aria-label'), b.textContent], ['button', 'rowchat', "Open ana's Claude chat", "Open ana's Claude chat", '']);
  assert.strictEqual(p.drawn(), null, 'no word of the host yet');
  assert.strictEqual(p.chat.heard(ON()), true);
  assert.deepStrictEqual(p.drawn(), ['dark']);
  assert.strictEqual(p.shown(p.button('ben')), false, 'only on the row the pointer is on, the selected one or one with the focus');
  assert.strictEqual(p.chat.heard(OFF), true);
  assert.strictEqual(p.drawn(), null);
  assert.deepStrictEqual([p.chat.heard({ type: 'state' }), p.chat.heard({})], [false, false], "another message is the page's own");
});

test('it is on the row under the pointer, on the selected one and on one with the focus in it, and on no other', () => {
  const p = page(['ana', 'ben', 'kim', 'dana']), row = (name) => p.d.getElementById(name);
  const on = () => [...p.list.children].filter((r) => p.shown(r.querySelector('button'))).map((r) => r.id);
  row('ana').classList.add('hover'); row('ben').classList.add('selected'); row('kim').focus();
  assert.deepStrictEqual(on(), [], 'without the Agents part on none');
  p.chat.heard(ON());
  assert.deepStrictEqual(on(), ['ana', 'ben', 'kim']);
  p.button('kim').focus();
  assert.deepStrictEqual(on(), ['ana', 'ben', 'kim'], 'also with the focus on the button itself');
  row('ana').classList.remove('hover'); row('ben').classList.remove('selected'); p.button('kim').blur();
  assert.deepStrictEqual(on(), []);
});

// what VS Code puts on a page's body: a light high contrast theme is also marked as a high contrast one
const THEMES = { 'vscode-light': 'light', 'vscode-dark': 'dark', 'vscode-high-contrast': 'dark', 'vscode-high-contrast vscode-high-contrast-light': 'light' };

test("its picture is the theme's, 16 pixels wide and high, of the icon a new chat would open with now", () => {
  for (const [theme, shown] of Object.entries(THEMES)) {
    const p = page(['ana'], { theme }); p.chat.heard(ON());
    assert.deepStrictEqual(p.drawn(), [shown], theme);
    for (const x of p.button('ana').children) { const s = p.w.getComputedStyle(x); assert.deepStrictEqual([s.width, s.height], ['16px', '16px'], theme); }
  }
  const p = page(), is = () => ['light', 'dark'].map((t) => p.d.body.style.getPropertyValue(`--rowchat-${t}`));
  p.chat.heard(ON());
  assert.deepStrictEqual(is(), [`url("${CUBE.light}")`, `url("${CUBE.dark}")`]);
  p.chat.heard(ON(SPLASH));
  assert.deepStrictEqual(is(), [`url("${SPLASH.light}")`, `url("${SPLASH.dark}")`]);
  for (const t of ['light', 'dark']) assert.ok(new RegExp(`\\.rowchat > \\.${t} \\{ background-image: var\\(--rowchat-${t}\\); \\}`).test(CSS), t);
});

test("with no icon to show, or one that can't be drawn, it is a plain bubble; a picture of the icon before changes nothing", () => {
  const p = page();
  p.chat.heard(ON(null));
  assert.deepStrictEqual([p.drawn(), p.images.length], [['plain'], 0]);
  p.chat.heard(ON());
  assert.deepStrictEqual([p.drawn(), p.images.map((i) => i.src)], [['dark'], [CUBE.light, CUBE.dark]]);
  p.chat.heard(ON(SPLASH));
  p.images[1].onerror();
  assert.deepStrictEqual(p.drawn(), ['dark'], 'one of the icon before');
  p.images[2].onerror();
  assert.deepStrictEqual(p.drawn(), ['plain']);
  p.chat.heard(ON());
  assert.deepStrictEqual(p.drawn(), ['dark'], 'another icon has come');
  p.chat.heard(ON(null));
  assert.deepStrictEqual(p.drawn(), ['plain'], 'there is none to show any more');
});

test("a click asks the host for the item's chat, once for a double click, and the row, which would open the item's page, hears nothing", () => {
  const p = page(); p.chat.heard(ON());
  p.click(p.button('ben')); p.click(p.button('ben'), 2);
  assert.deepStrictEqual([p.posted, p.rowClicks], [[{ type: 'claudeChat', row: 'list:ben', item: 'ben' }], []]);
  p.click(p.button('ben').firstChild, 0);
  assert.strictEqual(p.posted.length, 2, "Enter's click, with the number 0, on a picture in it");
  p.click(p.d.querySelector('#ben span'));
  assert.deepStrictEqual([p.posted.length, p.rowClicks], [2, ['ben']], "the rest of the row is the row's");
});

test("Enter and Space on it stay its own, as a page's keys would open the row; the other keys go on", () => {
  const p = page(); p.chat.heard(ON());
  p.key(p.button('ana'), 'Enter'); p.key(p.button('ana'), ' ');
  assert.deepStrictEqual(p.rowKeys, []);
  assert.strictEqual(p.button('ana').dispatchEvent(new p.w.KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true })), true, "the browser makes it the button's click");
  p.key(p.button('ana'), 'ArrowDown');
  assert.deepStrictEqual(p.rowKeys, ['ana']);
});

// A page's own Enter may open the selected row, so the keyboard isn't to fall off the button as a word of the host's comes
test('the button with the keyboard has it again as the rows are drawn anew; once its row is gone it is not given back', async () => {
  const p = page(); p.chat.heard(ON());
  p.d.getElementById('ana').classList.add('selected'); p.button('ana').focus();
  for (const them of [['ben', 'ana'], ['ana', 'ben']]) {
    const was = p.button('ana'); p.draw(them); await null;
    assert.deepStrictEqual([p.on(), p.shown(p.button('ana')), p.button('ana') === was], ['list:ana', true, false], 'its new row is neither selected nor under the pointer');
  }
  assert.strictEqual(p.button('ana').style.display, '', 'it is there by the keyboard alone');
  assert.deepStrictEqual(p.how.slice(1), [{ preventScroll: true }, { preventScroll: true }], 'and the list stays where he has scrolled it to');
  p.draw(['ben']); await null; p.draw(['ana', 'ben']); await null;
  assert.strictEqual(p.on(), 'body');
});

test('it is given the keyboard from nowhere and from its own row, where a page may put it, and from nothing else', async () => {
  const BOTH = ['ana', 'ben'], row = (p, name) => p.d.getElementById(name);
  const after = async (act) => { const p = page(BOTH); p.chat.heard(ON()); await null; row(p, 'ana').focus(); p.button('ana').focus(); await act(p); await null; return p.on(); };
  assert.strictEqual(await after((p) => { p.draw(BOTH); row(p, 'ana').focus(); }), 'list:ana', 'the page puts it on the row');
  assert.strictEqual(await after((p) => { p.button('ana').blur(); p.draw(BOTH); }), 'list:ana', 'a browser may say that it has left just before its row goes');
  assert.strictEqual(await after(async (p) => { row(p, 'ben').classList.add('selected'); p.button('ben').focus(); await null; p.draw(BOTH); }), 'list:ben', 'it had gone on to the next button');
  assert.strictEqual(await after(async (p) => { p.d.body.append(p.d.createElement('div')); await null; p.draw(BOTH); }), 'list:ana', 'something else in the page changes first');
  assert.strictEqual(await after((p) => { p.draw(BOTH); row(p, 'ben').focus(); }), 'ben', 'the page puts it on another row');
  assert.strictEqual(await after(async (p) => { p.button('ana').blur(); await null; p.draw(BOTH); }), 'body', 'it had left the button');
  assert.strictEqual(await after(async (p) => { row(p, 'ben').focus(); await null; p.draw(BOTH); }), 'body', 'it had gone on to another row');
  assert.strictEqual(await after((p) => { p.d.hasFocus = () => false; p.draw(BOTH); }), 'body', 'it is elsewhere in the window, where he may be typing');
  assert.strictEqual(await after(async (p) => { row(p, 'ben').focus(); await null; p.d.querySelector('#ana').remove(); }), 'ben', 'another row has it');
});

test('what the click had to say is a line under its row, in place of the one before, until it has nothing to say', () => {
  const p = page(); p.chat.heard(ON());
  p.chat.heard(note('ana', null));
  assert.deepStrictEqual(p.under(), ['ana', 'ben'], 'nothing to say, and nothing said before');
  assert.strictEqual(p.chat.heard(note('ana', 'Its chat is open in the works window.')), true);
  assert.deepStrictEqual(p.under(), ['ana', 'Its chat is open in the works window.', 'ben']);
  assert.strictEqual(p.list.children[1].className, 'rowchat-note');
  p.chat.heard(note('ben', 'Looking for its chat…'));
  assert.deepStrictEqual(p.under(), ['ana', 'ben', 'Looking for its chat…'], 'one line at a time');
  p.chat.heard(note('ana', null));
  assert.deepStrictEqual(p.under(), ['ana', 'ben', 'Looking for its chat…'], "the word on a row clicked before isn't about this one");
  p.chat.heard(note('ben', null));
  assert.deepStrictEqual(p.under(), ['ana', 'ben']);
});

test('a screen reader is told it in an element that was there before, out of sight: one that comes with its words may say nothing', () => {
  const p = page(); p.chat.heard(ON());
  const told = p.d.querySelector('[role="status"]'), s = p.w.getComputedStyle(told);
  assert.deepStrictEqual([p.d.body.lastChild === told, told.textContent, s.position, s.width, s.height, s.overflow], [true, '', 'fixed', '1px', '1px', 'hidden']);
  for (const text of ['Looking for its chat…', 'Its chat is open in the works window.', null]) {
    p.chat.heard(note('ana', text));
    assert.strictEqual(told.textContent, text || '');
  }
  assert.strictEqual(p.d.querySelectorAll('[role]').length, 1, 'and it is told once');
  const last = p.d.createElement('div'); p.d.body.append(last); p.chat.heard(ON(SPLASH)); p.chat.heard(note('ana', 'here'));
  assert.strictEqual(told.nextSibling, last, 'and not again as another icon or word comes: it stays where it is');
});

test('the line is text, whatever is in it', () => {
  const p = page(); p.chat.heard(note('ana', 'Its chat is open in the <b>works</b> window.'));
  assert.strictEqual(p.list.children[1].innerHTML, 'Its chat is open in the &lt;b&gt;works&lt;/b&gt; window.');
});

test('the line stays under its row as the rows are drawn anew, moved or not; with the row gone it waits for it', async () => {
  const p = page(); p.chat.heard(ON()); p.chat.heard(note('ana', 'here'));
  p.draw(['ana', 'ben']); await null;
  assert.deepStrictEqual(p.under(), ['ana', 'here', 'ben']);
  p.draw(['ben', 'ana']); await null;
  assert.deepStrictEqual(p.under(), ['ben', 'ana', 'here']);
  p.draw(['ben']); await null;
  assert.deepStrictEqual(p.under(), ['ben']);
  p.draw(['ana']); await null;
  assert.deepStrictEqual(p.under(), ['ana', 'here']);
  p.draw(['ana', 'ben']); p.chat.place();
  assert.deepStrictEqual(p.under(), ['ana', 'here', 'ben'], 'at once, for a page that asks');
});

test('a page with rows of another kind says so, and the line goes under one of those too', () => {
  const p = page(['ana'], { rows: '.row, .path' }), path = p.d.createElement('div');
  path.className = 'path'; path.append(p.chat.button('Open it', 'path:top', {})); p.list.prepend(path);
  p.chat.heard({ type: 'claudeChatNote', row: 'path:top', text: 'here' });
  assert.strictEqual(path.nextElementSibling.textContent, 'here');
  p.chat.heard(note('ana', 'there'));
  assert.strictEqual(p.list.lastChild.textContent, 'there');
});

const justAfter = () => new Promise((r) => { setTimeout(r, 5); });   // the page's own timer, of 0, has run by then

test('the next click or key in the side bar takes the line away for good, just after it: what it was for has not moved', async () => {
  for (const act of [(p) => p.click(p.d.body), (p) => p.key(p.d.body, 'ArrowDown'), (p) => p.click(p.button('ben'))]) {
    const p = page(); p.chat.heard(ON()); p.chat.heard(note('ana', 'here'));
    act(p);
    assert.deepStrictEqual(p.under(), ['ana', 'here', 'ben']);
    await justAfter();
    assert.deepStrictEqual(p.under(), ['ana', 'ben']);
    p.draw(['ana', 'ben']); await null;
    assert.deepStrictEqual(p.under(), ['ana', 'ben']);
  }
  const p = page(); p.chat.heard(ON()); p.chat.heard(note('ana', 'here'));
  p.click(p.button('ben')); p.chat.heard(note('ben', 'there')); await justAfter();
  assert.deepStrictEqual(p.under(), ['ana', 'ben', 'there'], "the click's own line, had it come by then, stays");
});

// A click is a press and a release on the same thing: what moves in between is clicked in the place of another, or not at all
test('while the main button is down the line waits: it comes, changes or goes just after the click', async () => {
  const p = page(), BOTH = ['ana', 'ben'];
  const press = (type, button = 0) => (type === 'blur' ? p.w : p.list.firstChild).dispatchEvent(new p.w.MouseEvent(type, { bubbles: true, button }));
  for (const type of ['pointerdown', 'pointerup', 'pointercancel']) p.list.addEventListener(type, (e) => e.stopPropagation());   // a page may keep them to itself
  p.chat.heard(ON());
  press('pointerdown');
  p.chat.heard(note('ana', 'Looking for its chat…')); p.chat.heard(note('ana', 'here'));
  assert.deepStrictEqual(p.under(), BOTH);
  press('pointerup'); p.click(p.button('ben'));
  assert.deepStrictEqual(p.under(), BOTH, 'the click comes first');
  await justAfter();
  assert.deepStrictEqual(p.under(), ['ana', 'here', 'ben'], 'the last of them');
  for (const [end, next, is] of [['pointerup', null, BOTH], ['pointercancel', 'there', ['ana', 'there', 'ben']], ['blur', null, BOTH]]) {
    const was = p.under(); press('pointerdown'); p.chat.heard(note('ana', next));
    assert.deepStrictEqual(p.under(), was, end);
    press(end); await justAfter();
    assert.deepStrictEqual(p.under(), is, end);
  }
  press('pointerdown', 2); p.chat.heard(note('ana', 'at once'));
  assert.deepStrictEqual(p.under(), ['ana', 'at once', 'ben'], 'the other buttons click no row');
});

test('what came during a press stays in its order, also with another press or word before it is drawn', async () => {
  const p = page(), press = (type) => p.d.body.dispatchEvent(new p.w.MouseEvent(type, { bubbles: true, button: 0 }));
  p.chat.heard(ON());
  press('pointerdown'); p.chat.heard(note('ana', 'Looking for its chat…')); press('pointerup'); press('pointerdown');
  await justAfter();
  assert.deepStrictEqual(p.under(), ['ana', 'ben'], 'pressed again at once');
  press('pointerup'); p.chat.heard(note('ana', null));
  await justAfter();
  assert.deepStrictEqual(p.under(), ['ana', 'ben'], 'the last word was that there is nothing to say');
  p.chat.heard(note('ana', 'here'));
  assert.deepStrictEqual(p.under(), ['ana', 'here', 'ben'], 'and nothing waits any more');
  press('pointerdown'); p.chat.heard(note('ana', 'there')); p.chat.heard(note('ben', null)); press('pointerup');
  await justAfter();
  assert.deepStrictEqual(p.under(), ['ana', 'there', 'ben'], 'each is heard: one row has nothing to say, the one before it has');
});

// The PRs window takes no click for a moment on what has moved (its page's `steady`), so it is told of each move
test('a page that has a say in what moves is given each change: a line that comes, and one that goes', async () => {
  const seen = [], p = page(['ana', 'ben'], { change: (fn) => { const before = p.under(); fn(); seen.push([before, p.under()]); } });
  p.chat.heard(ON());
  p.chat.heard(note('ana', 'here'));
  p.click(p.d.body); p.click(p.d.body); await justAfter();
  assert.deepStrictEqual(seen, [[['ana', 'ben'], ['ana', 'here', 'ben']], [['ana', 'here', 'ben'], ['ana', 'ben']]]);
});

// ---- the Repos side bar: the PRs of Needs you and Review requests (note 512), in its own page with its own scripts

/** Its page as the host makes it, each script and style sheet run or read where its HTML names it; `say` is the host's. */
function repos(t) {
  const names = { scriptUri: 'page.js', selectUri: 'select.js', boxUri: 'deletebox.js', waitingUri: 'waiting.js', rowChatUri: 'rowChat.js', boxCssUri: 'deletebox.css', rowChatCssUri: 'rowChat.css' };
  const html = require('../parts/repos/src/page').pageHtml({ cspSource: 'x', nonce: 'n', ...names })
    .replace(/<link rel="stylesheet" href="([^"]+)">/g, (_, file) => `<style>${read('repos', file)}</style>`);
  const { window: w } = new JSDOM(html, { runScripts: 'outside-only', pretendToBeVisual: true });
  t.after(() => w.close());
  const d = w.document, posted = [];
  w.addEventListener('error', (e) => { e.preventDefault(); uncaught.push(String(e.error)); });
  w.Image = function Image() {};
  w.acquireVsCodeApi = () => ({ postMessage: (m) => posted.push(JSON.parse(JSON.stringify(m))), getState: () => ({ folds: { requests: true, teams: true } }), setState() {} });
  for (const s of d.querySelectorAll('script[src]')) w.eval(read('repos', s.getAttribute('src')));
  const say = (data) => w.dispatchEvent(new w.MessageEvent('message', { data }));
  const PR = (n, more = {}) => ({ url: `https://github.com/acme/widgets/pull/${n}`, repo: 'acme/widgets', number: n, title: `Change ${n}`, author: 'Ben Doe', account: 'octo-dev', isDraft: false, at: '2026-03-01T00:00:00Z', ...more });
  const view = (needs, you = [], teams = [], bots = []) => say({ type: 'waiting', view: { signedIn: true, checked: true, notes: [],
    needsYou: needs.map((n) => PR(n, { why: 'asks your review', dot: 'ask', mark: `m${n}` })), requests: { you: you.map((n) => PR(n)), teams: teams.map((n) => PR(n)), bots: bots.map((n) => PR(n)), more: 0 } } });
  const row = (key) => [...d.querySelectorAll('.wrow')].find((x) => x.dataset.key === `${key.split(' ')[0]}:${PR(key.split(' ')[1]).url}`);
  const button = (key) => row(key).querySelector('.rowchat');
  const click = (n, detail = 1) => n.dispatchEvent(new w.MouseEvent('click', { bubbles: true, cancelable: true, detail }));
  const key = (n, k) => n.dispatchEvent(new w.KeyboardEvent('keydown', { key: k, bubbles: true, cancelable: true }));
  /** The lines of the two folders, each by its key, and the one that says where a chat is by its words. */
  const lines = () => [...d.getElementById('waiting').children].map((x) => x.dataset.key?.replace(/:https.*\//, ' ') || x.textContent);
  posted.length = 0;
  return { w, d, say, view, row, button, click, key, lines, posted, url: (n) => PR(n).url };
}

test("Repos: each PR of Needs you and Review requests has the button, after its title; the PR's page stays shut", (t) => {
  const p = repos(t);
  p.say(ON()); p.view([1], [1, 2], [3], [4]);
  assert.deepStrictEqual(p.lines(), ['fold:needs', 'needs 1', 'fold:requests', 'fold:you', 'you 1', 'you 2', 'fold:teams', 'teams 3', 'fold:bots']);
  const pieces = (key) => [...p.row(key).querySelector('.wline').children].map((x) => x.className);
  assert.deepStrictEqual(['needs 1', 'you 1', 'teams 3'].map(pieces), [['wtitle', 'rowchat', 'act wclear'], ['wtitle', 'rowchat'], ['wtitle', 'rowchat']]);
  assert.strictEqual(p.d.querySelectorAll('.rowchat').length, 4, 'and nothing else has one');
  assert.strictEqual(p.button('needs 1').title, "Open this PR's Claude chat");
  p.click(p.button('needs 1')); p.click(p.button('needs 1'), 2); p.click(p.button('you 1')); p.click(p.button('teams 3'));
  const asked = (list, n) => ({ type: 'claudeChat', row: `${list}:${p.url(n)}`, url: p.url(n) });
  assert.deepStrictEqual(p.posted.splice(0), [asked('needs', 1), asked('you', 1), asked('teams', 3)]);
  p.click(p.row('you 2').querySelector('.wsub'));
  assert.deepStrictEqual(p.posted, [{ type: 'waitingOpen', url: p.url(2) }], "the rest of the row is the row's");
});

test('Repos: it shows on the row that has the focus while the Agents part is there, and its looks come after the page\'s own', (t) => {
  const p = repos(t), shown = (key) => p.w.getComputedStyle(p.button(key)).display !== 'none';
  p.view([1, 2]); p.row('needs 1').focus();
  assert.deepStrictEqual([shown('needs 1'), shown('needs 2')], [false, false], 'no word of the host yet');
  p.say(ON());
  assert.deepStrictEqual([shown('needs 1'), shown('needs 2')], [true, false]);
  p.say(OFF);
  assert.strictEqual(shown('needs 1'), false);
  const css = [...p.d.querySelectorAll('style')].map((s) => s.textContent);
  assert.deepStrictEqual(css.map((x) => [x === CSS, x.includes('.wrow {')]), [[false, false], [false, true], [true, false]]);
  assert.match(css[1], /\.rowchat-on \.wrow:hover \.rowchat, \.rowchat-on \.wrow:focus-within \.rowchat \{ display: inline-flex; \}/);
});

test('Repos: what there is to say goes under the row clicked, also when its PR is in two lists, and stays as they are drawn anew', async (t) => {
  const p = repos(t), at = (n) => ({ type: 'claudeChatNote', row: `you:${p.url(n)}`, text: 'here' });
  p.say(ON()); p.view([1], [1, 2]);
  p.say(at(1));
  const lines = ['fold:needs', 'needs 1', 'fold:requests', 'fold:you', 'you 1', 'here', 'you 2'];
  assert.deepStrictEqual(p.lines(), lines);
  p.view([1], [1, 2]);
  assert.deepStrictEqual(p.lines(), lines, 'at once: the page then looks at where things are');
  p.click(p.d.body); await justAfter();
  assert.deepStrictEqual(p.lines(), lines.filter((x) => x !== 'here'));
});

test('Repos: as the line comes, goes or is drawn anew the tree under it has moved, so what is pinned over it is looked at again', async (t) => {
  const p = repos(t), tree = p.d.getElementById('tree'), rect = tree.getBoundingClientRect.bind(tree), seen = [];
  tree.getBoundingClientRect = () => { seen.push(p.lines().includes('here')); return rect(); };
  p.say({ type: 'rows', parent: null, rows: [{ id: 'o:octo-dev', label: 'octo-dev', hasChildren: true, contextValue: 'owner' }] });
  p.say(ON()); p.view([1]); seen.length = 0;
  p.say({ type: 'claudeChatNote', row: `needs:${p.url(1)}`, text: 'here' });
  p.view([1]);
  p.click(p.d.body); await justAfter();
  assert.deepStrictEqual(seen, [true, true, false], 'each time once it is as it is to be');
  assert.ok([...p.d.querySelectorAll('style')].some((s) => s.textContent.includes('.rowchat-note + .wsec,')), 'under the last row of a folder, the next heading keeps its line');
});

test("Repos: Enter and Space on the button are its own, and the arrows go on from its row; drawn anew it keeps the focus while its row is there", async (t) => {
  const p = repos(t), on = () => { const a = p.d.activeElement; return `${a.closest('[data-key]')?.dataset.key.replace(/:https.*\//, ' ')}${a.matches('.rowchat') ? ' chat' : ''}`; };
  p.say(ON()); p.view([1, 2, 3]);
  p.button('needs 1').focus();
  p.key(p.button('needs 1'), 'Enter'); p.key(p.button('needs 1'), ' ');
  assert.deepStrictEqual(p.posted, [], "the browser makes them the button's click");
  p.view([1, 2, 3]); await null;
  assert.strictEqual(on(), 'needs 1 chat');
  p.key(p.d.activeElement, 'ArrowDown');
  assert.strictEqual(on(), 'needs 2');
  p.view([1, 2, 3]); await null;
  assert.strictEqual(on(), 'needs 2', "the row's own focus stays the row's");
  p.button('needs 2').focus(); p.view([1, 3]); await null;
  assert.strictEqual(on(), 'needs 3', 'its row gone, the next one has it, and not its button: Enter would open another chat');
});
