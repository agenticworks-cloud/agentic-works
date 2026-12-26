'use strict';
// A picture's tab (src/pictureTab.js) against a fake editor area, whose groups expand and come back, and whose layout's
// sizes read, as VS Code 1.148's do (tried live, 2026-12-24).
const test = require('node:test'); const assert = require('node:assert');
const { createPictureTabs } = require('../src/pictureTab'); const { total } = require('../src/editorArea');

const uri = (p) => ({ fsPath: p, toString: () => 'file://' + p });
const PIC = uri('/tmp/agentic-works-files-a/pic.png'), PIC2 = uri('/tmp/agentic-works-files-b/two.png');

/** An editor area `width` wide: groups[i] is a group's tabs, the first in front; `expanded` the group that fills it. */
function area({ groups = 2, width = 1000 } = {}) {
  const subs = new Set(), log = [], shown = [];
  const a = { width, expanded: null, toggles: 0, log, shown, subs, fail: null, groups: Array.from({ length: groups }, () => ({ tabs: [] })) };
  const TOGGLE = 'workbench.action.toggleMaximizeEditorGroup';
  const layout = () => ({ orientation: 0, groups: a.groups.map((g, i) => ({ size: a.expanded === i ? a.width : a.width / a.groups.length })) });
  const close = (t) => { for (const g of a.groups) g.tabs = g.tabs.filter((x) => x !== t); for (const f of [...subs]) f({ opened: [], closed: [t], changed: [] }); };
  a.close = close;
  /** He double-clicks a tab. */
  a.doubleClick = () => { a.expanded = a.expanded === null ? 0 : null; };
  a.vscode = {
    commands: { executeCommand: async (id, u, viewer) => {
      if (a.fail === id) throw new Error('no ' + id);
      if (id === 'vscode.openWith') { a.groups[0].tabs.unshift({ input: { uri: u, viewType: viewer } }); return undefined; }
      if (id === 'vscode.getEditorLayout') return layout();
      if (id === TOGGLE) { a.toggles++; a.doubleClick(); return undefined; }
      throw new Error('unexpected ' + id);
    } },
    window: { tabGroups: { get all() { return a.groups; }, get activeTabGroup() { return { activeTab: a.groups[0].tabs[0] }; },
      onDidChangeTabs: (f) => { subs.add(f); return { dispose: () => subs.delete(f) }; },
      close: async (t) => { close(t); return true; } } },
  };
  a.panel = { reveal: () => shown.push(a.expanded) };
  a.pictures = createPictureTabs({ vscode: a.vscode, log: (e) => log.push(String(e.message || e)) });
  a.open = (u = PIC) => a.pictures.open(u, 'viewer', a.panel);
  a.tabs = () => a.groups[0].tabs.map((t) => t.input.uri);
  return a;
}
const settle = () => new Promise((r) => setTimeout(r, 5));

test('Open shows the picture and expands its group; Close closes it, brings the others back and shows the chat', async () => {
  const a = area();
  await a.open();
  assert.deepStrictEqual([a.tabs(), a.expanded, a.toggles], [[PIC], 0, 1]);
  await a.pictures.close(PIC);
  assert.deepStrictEqual([a.tabs(), a.expanded, a.toggles], [[], null, 2]);
  assert.deepStrictEqual(a.shown, [null], 'the chat, once the groups are back');
});

test('the tab\'s own × brings the others back too', async () => {
  const a = area();
  await a.open();
  a.close(a.groups[0].tabs[0]); await settle();
  assert.deepStrictEqual([a.expanded, a.toggles], [null, 2]);
});

test('another tab closing leaves the picture expanded', async () => {
  const a = area(), other = { input: { uri: uri('/x/notes.txt') } }, page = { input: { viewType: 'mainThreadWebview-chat' } }, bare = {};
  a.groups[0].tabs.push(other, page, bare);
  await a.open();
  for (const t of [other, page, bare]) a.close(t);
  await settle();
  assert.deepStrictEqual([a.expanded, a.toggles], [0, 1]);
});

test('expanded by him already: Open and Close leave it so', async () => {
  const a = area();
  a.doubleClick();
  await a.open();
  assert.strictEqual(a.expanded, 0);
  await a.pictures.close(PIC);
  assert.deepStrictEqual([a.expanded, a.tabs(), a.log], [0, [], []]);
});

test('brought back by him while the picture is open: Close only closes it', async () => {
  const a = area();
  await a.open();
  a.doubleClick();
  await a.pictures.close(PIC);
  assert.deepStrictEqual([a.expanded, a.toggles], [null, 1], 'nothing expands, even for a moment');
});

test('the window made wider meanwhile: Close still knows which way it is', async () => {
  const a = area();
  await a.open(); a.width = 1600;
  await a.pictures.close(PIC);
  assert.strictEqual(a.expanded, null, 'expanded: brought back');
  await a.open(); a.doubleClick(); a.width = 1200;
  await a.pictures.close(PIC);
  assert.strictEqual(a.expanded, null, 'brought back by him: left so');
});

test('a second picture opened from the chat while the first is expanded: still expanded, and its Close brings the others back', async () => {
  for (const width of [1000, 1300]) {
    const a = area();
    await a.open(); a.width = width; await a.open(PIC2);
    assert.strictEqual(a.expanded, 0);
    await a.pictures.close(PIC2);
    assert.deepStrictEqual([a.expanded, a.tabs()], [null, [PIC]]);
    await a.pictures.close(PIC);
    assert.deepStrictEqual([a.expanded, a.tabs()], [null, []]);
  }
});

test('the window made wider between two pictures, then the others brought back by him: Close only closes it', async () => {
  const a = area();
  await a.open(); a.width = 1300; await a.open(PIC2); a.doubleClick();
  const before = a.toggles;
  await a.pictures.close(PIC2);
  assert.deepStrictEqual([a.expanded, a.toggles], [null, before], 'nothing expands, even for a moment');
});

test('the others back with the second picture, then expanded by him: the first one\'s Close leaves it so', async () => {
  const a = area();
  await a.open(); await a.open(PIC2); await a.pictures.close(PIC2);
  a.doubleClick();
  await a.pictures.close(PIC);
  assert.deepStrictEqual([a.expanded, a.tabs()], [0, []]);
});

test('two pictures from two chats: each one\'s Close shows its own chat', async () => {
  const a = area(), shown = [], chat = (name) => ({ reveal: () => shown.push(name) });
  await a.pictures.open(PIC, 'viewer', chat('Team')); await a.pictures.open(PIC2, 'viewer', chat('Plans'));
  await a.pictures.close(PIC); await a.pictures.close(PIC2);
  assert.deepStrictEqual(shown, ['Team', 'Plans']);
});

test('the chat\'s own tab closed meanwhile: Close closes the picture and brings the others back, without an error', async () => {
  const a = area();
  a.panel.reveal = () => { throw new Error('Webview is disposed'); };   // what VS Code's own does then
  await a.open(); await a.pictures.close(PIC);
  assert.deepStrictEqual([a.tabs(), a.expanded, a.log], [[], null, []]);
});

test('several tabs closed at once, the picture not the first: the others come back', async () => {
  const a = area();
  await a.open();
  const [pic] = a.groups[0].tabs, other = { input: { uri: uri('/x/notes.txt') } };
  a.groups[0].tabs = [];
  for (const f of a.subs) f({ opened: [], closed: [other, pic], changed: [] });
  await settle();
  assert.strictEqual(a.expanded, null);
});

test('Close told no file (a key of his own on the command): the picture in front', async () => {
  const a = area();
  await a.open(); await a.open(PIC2);
  await a.pictures.close();
  assert.deepStrictEqual([a.tabs(), a.expanded], [[PIC], null]);
  const b = area({ groups: 1 });
  await b.pictures.close();
  assert.deepStrictEqual(b.log, [], 'no tab at all: nothing');
});

test('one group: nothing to hide, so nothing is expanded', async () => {
  const a = area({ groups: 1 });
  await a.open(); await a.pictures.close(PIC);
  assert.deepStrictEqual([a.toggles, a.tabs()], [0, []]);
});

test('Open twice at once: one after the other, and the others come back', async () => {
  const a = area();
  await Promise.all([a.open(), a.open(PIC2)]);
  assert.strictEqual(a.expanded, 0);
  await Promise.all([a.pictures.close(PIC), a.pictures.close(PIC2)]);
  assert.deepStrictEqual([a.expanded, a.tabs()], [null, []]);
});

test('a picture from before a reload: Close closes it, and touches nothing else', async () => {
  const a = area();
  a.groups[1].tabs.push({ input: { uri: PIC } });
  await a.pictures.close(PIC);
  assert.deepStrictEqual([a.groups[1].tabs, a.toggles, a.shown], [[], 0, []]);
});

test('a VS Code that can\'t expand still shows the picture, and one that can\'t show it expands nothing', async () => {
  const a = area(); a.fail = 'workbench.action.toggleMaximizeEditorGroup';
  await a.open();
  assert.deepStrictEqual([a.tabs(), a.log.length], [[PIC], 1]);
  const b = area(); b.fail = 'vscode.openWith';
  await assert.rejects(b.open(), /no vscode.openWith/);
  assert.strictEqual(b.toggles, 0);
  b.fail = null; await b.open();
  assert.strictEqual(b.expanded, 0, 'the next Open works');
});

test('disposed: no longer listening', async () => {
  const a = area();
  a.pictures.dispose();
  assert.strictEqual(a.subs.size, 0);
});

test('the sizes of a layout with groups inside groups', () => {
  assert.deepStrictEqual(total({ groups: [{ size: 300 }, { size: 700, groups: [{ size: 200 }, { size: 400 }] }] }), { groups: 3, size: 1600 });
  assert.deepStrictEqual(total(undefined), { groups: 0, size: 0 });
});
