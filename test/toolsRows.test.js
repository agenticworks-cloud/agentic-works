'use strict';
// The tools rows script alone, two lists on one page (as the Get started page and the tools page will each hold one).
const assert = require('node:assert');
const path = require('node:path');

const root = path.join(__dirname, '..');
const { JSDOM, VirtualConsole } = require(require.resolve('jsdom', { paths: [path.join(root, 'parts', 'agents')] }));
const { TOOLS_ROWS_CSS, toolsRowsScript } = require(path.join(root, 'src', 'toolsRows'));

const virtualConsole = new VirtualConsole();
virtualConsole.on('jsdomError', (e) => { console.error('PAGE SCRIPT ERROR:', (e.detail && e.detail.message) || e.message); process.exitCode = 1; });
const html = `<!DOCTYPE html><html><head><style>${TOOLS_ROWS_CSS}</style></head><body><div id="a"></div><div id="b"></div><script>${toolsRowsScript()}</script></body></html>`;
const dom = new JSDOM(html, { runScripts: 'dangerously', virtualConsole });
const w = dom.window, d = w.document;
const row = (o) => Object.assign({ id: 'x', name: 'X', about: '', kind: 'none', page: '', state: 'unknown', reason: '', prompt: null, conflict: false, signedIn: false }, o);
const docs = row({ id: 'docs', name: 'Example Docs', kind: 'tokenPage', state: 'notConnected' });
const mail = row({ id: 'mail', name: 'Example Mail', kind: 'mcpTool', state: 'connecting',
  prompt: { text: 'Enter code: ABCD-1234', url: 'https://login.example.com/device', code: 'ABCD-1234' } });

const out = [];
const post = (type, id, extra) => out.push([type, id, extra]);
const a = new w.ToolsList(d.getElementById('a'), post);
const b = new w.ToolsList(d.getElementById('b'), post);
a.show([docs, mail]);
b.show([mail]);

assert.strictEqual(d.querySelectorAll('#a .tool').length, 2);
assert.strictEqual(d.querySelectorAll('#b .tool').length, 1);

[...d.querySelectorAll('#b button')].find((x) => x.textContent === 'Copy code and open').click();
assert.deepStrictEqual(out.pop(), ['copyAndOpen', 'mail', undefined]);

const field = d.querySelector('#a .tool[data-id="docs"] input');
field.value = 'half';
a.show([docs, mail]);
assert.strictEqual(d.querySelector('#a .tool[data-id="docs"] input').value, 'half', 'a token being typed survives');
assert.strictEqual(d.querySelector('#a .tool[data-id="docs"] input'), field, 'the same element');

// a row in its place isn't moved, as a move takes the focus out of a box being typed in: not by an update (a check
// ending, a wrong token's answer), nor by a row that comes before it or goes; a row out of place is put in order
{
  const order = () => [...d.querySelectorAll('#a .tool')].map((e) => e.dataset.id);
  const kept = (rows, ids, why) => { a.show(rows); assert.deepStrictEqual(order(), ids, why); assert.strictEqual(d.activeElement, field, why); };
  field.focus();
  kept([{ ...docs, reason: 'HTTP 401' }, mail], ['docs', 'mail'], 'an update');
  const chat = row({ id: 'chat', kind: 'command', state: 'notConnected' });
  kept([chat, docs, mail], ['chat', 'docs', 'mail'], 'a row before it');
  kept([docs, mail], ['docs', 'mail'], 'that row gone');
  kept([docs, chat, mail], ['docs', 'chat', 'mail'], 'a row after it');
  a.show([mail, chat, docs]);
  assert.deepStrictEqual(order(), ['mail', 'chat', 'docs'], 'another order');
  assert.strictEqual(d.querySelector('#a').firstElementChild.className, 'count', 'the count still over them');
  a.show([docs, mail]);
  assert.deepStrictEqual(order(), ['docs', 'mail']);
}

// a command row's button: the company file's label, else Connect
{
  const c = d.createElement('div'); d.body.appendChild(c);
  const l = new w.ToolsList(c, post);
  l.show([row({ id: 't1', kind: 'command', button: 'Sign in with Example' }), row({ id: 't2', kind: 'command' })]);
  const label = (id) => [...c.querySelectorAll(`.tool[data-id="${id}"] button`)].map((x) => x.textContent);
  assert.ok(label('t1').includes('Sign in with Example') && !label('t1').includes('Connect'));
  assert.ok(label('t2').includes('Connect'));
  [...c.querySelectorAll('.tool[data-id="t1"] button')].find((x) => x.textContent === 'Sign in with Example').click();
  assert.deepStrictEqual(out.pop(), ['connect', 't1', undefined]);
}

// nothing tried yet: the reason alone, not shown as a fault; a failed check: "Not connected: ..." in red
{
  const c = d.createElement('div'); d.body.appendChild(c);
  const l = new w.ToolsList(c, post);
  l.show([row({ id: 'n1', kind: 'command', state: 'notConnected', reason: 'Not signed in yet.', notYet: true }),
    row({ id: 'n2', kind: 'command', state: 'notConnected', reason: 'token expired' })]);
  const st = (id) => c.querySelector(`.tool[data-id="${id}"] .state`);
  assert.strictEqual(st('n1').textContent, 'Not signed in yet.');
  assert.ok(!st('n1').classList.contains('bad'));
  assert.strictEqual(st('n2').textContent, 'Not connected: token expired');
  assert.ok(st('n2').classList.contains('bad'));
}

// how many are connected, over the rows; a connected row folds to its name and state, and a click on its name opens it
{
  const c = d.createElement('div'); d.body.appendChild(c);
  const l = new w.ToolsList(c, post);
  const three = (s1, s2, s3) => [row({ id: 'c1', name: 'One', about: 'About one.', kind: 'tokenPage', state: s1 }),
    row({ id: 'c2', name: 'Two', about: 'About two.', kind: 'command', state: s2 }),
    row({ id: 'c3', name: 'Three', about: 'About three.', kind: 'command', state: s3 })];
  l.show(three('connected', 'notConnected', 'notConnected'));
  const count = c.querySelector('.count');
  assert.ok(count, 'a count line');
  assert.strictEqual(count.textContent, '1 of 3 connected');
  assert.strictEqual(c.firstElementChild, count, 'over the rows');
  assert.strictEqual(count.getAttribute('role'), 'status', 'read out as it changes');
  const shown = (e) => { for (let x = e; x && x !== c; x = x.parentElement) if (x.hidden || w.getComputedStyle(x).display === 'none') return false; return true; };
  const tool = (id) => c.querySelector(`.tool[data-id="${id}"]`);
  assert.ok(tool('c1').classList.contains('folded'));
  assert.ok(!shown(tool('c1').querySelector('.about')), 'a connected row hides its words');
  assert.ok(![...tool('c1').querySelectorAll('button, input')].some(shown), 'and its controls');
  assert.ok(shown(tool('c1').querySelector('.state')) && shown(tool('c1').querySelector('.name')), 'its name and state stay');
  assert.ok(shown(tool('c2').querySelector('.about')) && !tool('c2').classList.contains('folded'), 'a row not connected is whole');
  tool('c1').querySelector('.name').click();
  assert.ok(!tool('c1').classList.contains('folded') && shown(tool('c1').querySelector('.about')), 'a click on the name opens it');
  l.show(three('connected', 'notConnected', 'notConnected'));
  assert.ok(!tool('c1').classList.contains('folded'), 'and it stays open across updates');
  tool('c1').querySelector('.name').click();
  assert.ok(tool('c1').classList.contains('folded'), 'a second click folds it again');
  tool('c2').querySelector('.name').click();
  assert.ok(!tool('c2').classList.contains('folded'), 'a row not connected never folds');

  // a row turning connected takes the view to the next row not connected, after it, else before it
  const went = [];
  w.HTMLElement.prototype.scrollIntoView = function () { went.push(this.dataset.id); };
  l.show(three('connected', 'notConnected', 'notConnected'));
  assert.deepStrictEqual(went, [], 'nothing turned connected: the view stays');
  l.show(three('connected', 'connected', 'notConnected'));
  assert.deepStrictEqual(went, ['c3']);
  assert.strictEqual(count.textContent, '2 of 3 connected');
  assert.ok(tool('c2').classList.contains('folded'), 'the row just connected folds');
  assert.strictEqual(d.activeElement, tool('c3').querySelector('button'), "the next row's first control has the focus");
  went.length = 0;
  l.show(three('notConnected', 'connected', 'notConnected'));
  assert.deepStrictEqual(went, [], 'a row turning not connected moves nothing');
  assert.ok(!tool('c1').classList.contains('folded'), 'a row no longer connected is whole again');
  l.show(three('notConnected', 'connected', 'connected'));
  assert.deepStrictEqual(went, ['c1'], 'none after it: the first not connected before it');
  went.length = 0;
  l.show(three('connected', 'connected', 'connected'));
  assert.deepStrictEqual(went, [], 'all connected: nowhere to go');
  assert.strictEqual(count.textContent, '3 of 3 connected');
  delete w.HTMLElement.prototype.scrollIntoView;
}

// the first show, with rows connected already: the view stays where it is
{
  const c = d.createElement('div'); d.body.appendChild(c);
  const l = new w.ToolsList(c, post);
  const went = [];
  w.HTMLElement.prototype.scrollIntoView = function () { went.push(this.dataset.id); };
  l.show([row({ id: 'f1', kind: 'command', state: 'connected' }), row({ id: 'f2', kind: 'command', state: 'notConnected' })]);
  assert.deepStrictEqual(went, []);
  delete w.HTMLElement.prototype.scrollIntoView;
}

// a tool alone under a heading that names it (Get started's step for it): its row without its name, and never folded,
// as the step itself opens and closes; the rest is a row's as anywhere
{
  const c = d.createElement('div'); d.body.appendChild(c);
  const l = new w.ToolsList(c, post, { alone: true });
  const shown = (e) => { for (let x = e; x && x !== c; x = x.parentElement) if (x.hidden || w.getComputedStyle(x).display === 'none') return false; return true; };
  const one = (o) => row({ id: 'a1', name: 'Alone', about: 'About it.', kind: 'tokenPage', state: 'notConnected', ...o });
  l.show([one()]);
  const tool = c.querySelector('.tool'), name = tool.querySelector('.name');
  assert.ok(!shown(name), 'the heading over it has its name');
  assert.ok(shown(tool.querySelector('.about')) && shown(tool.querySelector('.state')) && shown(tool.querySelector('input')));
  assert.ok(!shown(c.querySelector('.count')));
  l.show([one({ state: 'connected' })]);
  assert.strictEqual(tool.querySelector('.state').textContent, 'Connected');
  assert.ok(!tool.classList.contains('folded') && shown(tool.querySelector('.about')) && shown(tool.querySelector('input')), 'connected: whole all the same');
  assert.ok(!shown(name) && !name.hasAttribute('role') && !name.hasAttribute('tabindex'), 'nothing to press on a name not there');
  l.show([one({ state: 'connected' })]);
  assert.ok(!tool.classList.contains('folded'), 'and after a later update');
  // the padding parts a row from the count and the rows by it: with none of them, the step's own spacing is enough
  const padding = (e) => { const s = w.getComputedStyle(e); return [s.paddingTop, s.paddingBottom]; };
  assert.deepStrictEqual(padding(tool), ['0px', '0px'], 'connected');
  l.show([one()]);
  assert.deepStrictEqual(padding(tool), ['0px', '0px'], 'and not connected');
  assert.deepStrictEqual(padding(d.querySelector('#a .tool')), ['10px', '10px'], "a list's rows keep theirs");
}

// focus(): the first row's first control there is to use; one hidden or disabled isn't, and with none the focus stays
{
  const c = d.createElement('div'); d.body.appendChild(c);
  const l = new w.ToolsList(c, post);
  field.focus();
  l.focus();
  assert.strictEqual(d.activeElement, field, 'no rows: left where it was');
  l.show([row({ id: 'g1', kind: 'command', state: 'checking' }), row({ id: 'g2', kind: 'command', state: 'notConnected' })]);
  l.focus();
  assert.strictEqual(d.activeElement, field, "the first row being checked: its button is disabled, and its hidden ones aren't there");
  l.show([row({ id: 'g1', kind: 'command', state: 'notConnected', button: 'Go' }), row({ id: 'g2', kind: 'command', state: 'notConnected' })]);
  l.focus();
  assert.strictEqual(d.activeElement, c.querySelector('.tool[data-id="g1"] button'));
  // of several, the first that can be used; while its token is checked that is the box, its buttons being disabled
  const paste = (state) => { l.show([row({ id: 'g3', kind: 'tokenPage', state })]); field.focus(); l.focus(); return d.activeElement; };
  assert.strictEqual(paste('notConnected').textContent, 'Open the page');
  assert.strictEqual(paste('checking'), c.querySelector('input'));
  // the focus itself scrolls nothing: whoever moves it brings the row into view
  const how = [];
  const button = c.querySelector('button');
  button.focus = (o) => { how.push(o); };
  paste('notConnected');
  assert.deepStrictEqual(how.map((o) => o && o.preventScroll), [true]);
}

// one row: no count; none: no count either
{
  const c = d.createElement('div'); d.body.appendChild(c);
  const l = new w.ToolsList(c, post);
  l.show([row({ id: 'o1', kind: 'command', state: 'notConnected' })]);
  assert.ok(c.querySelector('.count').hidden, 'one row says for itself whether it is connected');
  l.show([]);
  assert.ok(c.querySelector('.count').hidden);
}

console.log('toolsRows.test.js passed');
