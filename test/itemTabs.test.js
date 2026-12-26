'use strict';
// What the parts whose items open in tabs share, a copy each (an email thread, a chat, a ticket, a page; note 320, "After
// the extensions restart"): which tabs there are (src/savedTabs.js), how one opens and comes back (src/itemTabs.js), and
// what its page keeps and writes down (media/keptPage.js). The host's half is tested in each part, by the stories of
// test/oneTabPerKind.js; here are the page's half, in a DOM (jsdom from parts/agents), and the copies.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.join(__dirname, '..');
const { JSDOM } = require(require.resolve('jsdom', { paths: [path.join(ROOT, 'parts', 'agents')] }));
const PARTS = ['email', 'teams', 'jira'];
const read = (part, file) => fs.readFileSync(path.join(ROOT, 'parts', part, file), 'utf8');
const SCRIPT = read('email', 'media/keptPage.js');

test('each part has the same three files, byte for byte', () => {
  for (const file of ['src/savedTabs.js', 'src/itemTabs.js', 'media/keptPage.js']) {
    for (const part of PARTS) assert.ok(read(part, file) === read('email', file), `${part}: ${file}`);
  }
});

const attr = (s) => String(s).replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');
const plain = (x) => (x === undefined ? undefined : JSON.parse(JSON.stringify(x)));
/** What VS Code keeps for its pages: a window's own while it is open, or every window's, over a quit too. Each page made
 *  with it has the same. */
const store = () => new JSDOM('', { url: 'https://example.com/' }).window.sessionStorage;
const TAB = { kind: 'demo.item', tab: 'Demo', here: 'w1' };

/** A tab's page with keptPage.js in it: `data`, its body's; `state`, what VS Code kept for it; `storage` and `shared`, the
 *  window's and every window's, refused without. It has unsent text when what it keeps has a `text` that isn't blank. */
function page({ data = TAB, state, storage, shared } = {}) {
  const attributes = Object.entries(data).map(([name, value]) => ` data-${name}="${attr(value)}"`).join('');
  const { window: w } = new JSDOM(`<!doctype html><body${attributes}></body>`, { runScripts: 'outside-only' });   // with no url, it is refused both
  if (storage) Object.defineProperty(w, 'sessionStorage', { configurable: true, value: storage });
  if (shared) Object.defineProperty(w, 'localStorage', { configurable: true, value: shared });
  const posted = []; let saved = state;
  const vscode = { postMessage: (m) => posted.push(plain(m)), getState: () => saved, setState: (s) => { saved = plain(s); } };
  w.acquireVsCodeApi = () => vscode;
  w.eval(SCRIPT);
  const kept = w.keepPage && w.keepPage(vscode, (held) => held.text.trim() !== '');
  return { kept, posted, saved: () => plain(saved), typed: () => plain(kept.typed()) };
}
const held = (storage) => Object.fromEntries(Object.entries(storage));

test("what a page holds is kept in its tab, and written down in the window under its kind and its tab's title; that it has unsent text, for every window", () => {
  const storage = store(), shared = store(), p = page({ storage, shared });
  assert.deepStrictEqual([p.kept.state, held(storage), held(shared)], [undefined, {}, {}]);
  p.kept.keep({ id: 1, text: 'half a rep' });
  assert.deepStrictEqual(p.saved(), { id: 1, text: 'half a rep' });
  assert.deepStrictEqual([held(storage), held(shared)], [{ 'demo.item:Demo': '{"id":1,"text":"half a rep"}' }, { 'demo.unsent:w1:Demo': '1' }], 'and not the text there');
  p.kept.keep({ id: 1, text: ' \n' });
  assert.deepStrictEqual([held(storage), held(shared)], [{ 'demo.item:Demo': '{"id":1,"text":" \\n"}' }, {}]);
});

test('a page that comes back has what it kept, and writes it down; a new one lets go of what a tab of its title left', () => {
  const storage = store(), shared = store(), state = { id: 1, text: 'half a rep' };
  const p = page({ storage, shared, state });
  assert.deepStrictEqual([p.kept.state, storage.length, shared.length], [state, 1, 1]);
  page({ storage, shared });
  assert.deepStrictEqual([storage.length, shared.length], [0, 0]);
});

test('a page in a window that keeps nothing has all it had without', () => {
  const p = page({ state: { id: 1, text: 'half a rep' } });
  p.kept.keep({ id: 1, text: 'half a reply' });
  assert.deepStrictEqual([p.saved(), p.typed()], [{ id: 1, text: 'half a reply' }, []]);
});

// a page that came back with the words from before would be in the place of the ones he typed since
test('what the window has no room for is not written down, and what was there before it goes; the mark stays', () => {
  const storage = store(), shared = store(), p = page({ storage, shared }), marked = { 'demo.unsent:w1:Demo': '1' };
  p.kept.keep({ text: 'half a rep' });
  p.kept.keep({ text: 'a'.repeat(6e6) });
  assert.deepStrictEqual([p.saved().text.length, held(storage), held(shared)], [6e6, {}, marked]);
  p.kept.keep({ text: 'half a reply' });
  assert.deepStrictEqual([held(storage), held(shared)], [{ 'demo.item:Demo': '{"text":"half a reply"}' }, marked]);
});

test("the tabs with unsent text are the workspace's in every window, by their marks, and this window's, by what they wrote down, each once", () => {
  const storage = store(), shared = store(), left = (more, state, kept = { shared }) => page({ data: { ...TAB, ...more }, ...kept }).kept.keep(state);
  storage.setItem('of another page', 'nothing written down'); shared.setItem('of another page', '1');
  left({ tab: 'in another window' }, { text: 'a' });
  left({ tab: 'blank' }, { text: ' ' });
  left({ tab: "another workspace's", here: 'w2' }, { text: 'a' });
  left({ tab: "another kind's", kind: 'demo.other', here: 'w3' }, { text: 'a' }, { storage, shared });   // each kind has a word of its own
  left({ tab: 'in both' }, { text: 'a' }, { storage, shared });
  left({ tab: 'from before a folder was added', here: 'w0' }, { text: 'a' }, { storage, shared });
  left({ tab: 'blank here' }, { text: '' }, { storage, shared });
  assert.deepStrictEqual(page({ storage, shared }).typed().sort(), ['from before a folder was added', 'in another window', 'in both']);
});

// a tab whose words can't be read may be the one with his text: taken for one with none, it would close
test('what a tab wrote down that this page can\'t read is taken for unsent text, and the rest are read all the same', () => {
  const storage = store();
  storage.setItem('demo.item:broken', '{"text":'); storage.setItem("demo.item:another version's", '{"words":"a"}');
  page({ data: { ...TAB, tab: 'typed' }, storage }).kept.keep({ text: 'a' });
  page({ data: { ...TAB, tab: 'blank' }, storage }).kept.keep({ text: '' });
  assert.deepStrictEqual(page({ storage }).typed().sort(), ["another version's", 'broken', 'typed']);
  const shared = store(), back = page({ state: { words: 'a' }, shared });   // and in its own tab: it comes back, and says so
  assert.deepStrictEqual([back.kept.state, held(shared)], [{ words: 'a' }, { 'demo.unsent:w1:Demo': '1' }]);
});

test("the first page of a tab in place of one left takes over what that one wrote down: in its tab's keeping, and told to the host", () => {
  const storage = store(), state = { id: 1, text: 'half a rep' };
  page({ storage }).kept.keep(state);
  page({ data: { ...TAB, tab: 'Demo 2' }, storage }).kept.keep({ id: 2, text: '' });
  const first = page({ data: { kind: 'demo.item', was: 'Demo' }, storage });
  assert.deepStrictEqual([first.saved(), first.posted, first.kept], [state, [{ type: 'was', state }], undefined]);
  assert.strictEqual(storage.length, 2, 'and the left one still has its own');
});

test('with nothing written down, words that can\'t be read, or a window that keeps nothing, the first page says so and keeps nothing', () => {
  const broken = store(); broken.setItem('demo.item:Demo', '{"text":');
  for (const storage of [store(), broken, undefined]) {
    const first = page({ data: { kind: 'demo.item', was: 'Demo' }, storage });
    assert.deepStrictEqual([first.saved(), first.posted], [undefined, [{ type: 'was', state: null }]]);
  }
});
