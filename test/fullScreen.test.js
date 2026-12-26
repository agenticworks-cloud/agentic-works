'use strict';
// Full screen (src/fullScreen.js) against a fake window, whose Zen Mode and editor groups go as VS Code 1.148's do (tried
// live, 2026-12-26): one command for both ways of each, and a layout whose sizes tell an expanded group.
const test = require('node:test'); const assert = require('node:assert');
const { createFullScreen } = require('../src/fullScreen');
const { createPictureTabs } = require('../parts/teams/src/pictureTab');

const uri = (p) => ({ fsPath: p, toString: () => 'file://' + p });
const PIC = uri('/w/pic.png'), PIC2 = uri('/w/two.png'), CHAT = { input: { viewType: 'chat' } };

function area({ groups = 2, centerLayout } = {}) {
  const subs = new Set(), a = { zen: false, centred: false, expanded: null, toggles: 0, context: {}, fail: null, log: [], ran: [] };
  a.groups = Array.from({ length: groups }, (_, i) => ({ tabs: i || groups === 1 ? [{ input: { uri: PIC } }] : [CHAT] })); a.front = groups - 1;
  const width = () => (a.zen ? 1600 : 1000), tell = (closed, opened = []) => { for (const f of [...subs]) f({ opened, closed, changed: [] }); };
  const commands = {
    'vscode.getEditorLayout': () => ({ orientation: 0, groups: a.groups.map((g, i) => ({ size: a.expanded === i ? width() : width() / a.groups.length })) }),
    'workbench.action.toggleMaximizeEditorGroup': () => { a.toggles++; a.expanded = a.expanded === null ? a.front : null; },
    'workbench.action.toggleZenMode': () => { a.zen = !a.zen; a.centred = a.zen && centerLayout !== false; },
    'workbench.action.exitZenMode': () => { if (a.zen) commands['workbench.action.toggleZenMode'](); },
    'workbench.action.toggleCenteredLayout': () => { a.centred = !a.centred; },
    'vscode.openWith': (u) => { a.groups[a.front].tabs.unshift({ input: { uri: u } }); },
    setContext: (k, v) => { a.context[k] = v; },
  };
  a.vscode = {
    commands: { executeCommand: async (id, ...args) => { a.ran.push(id); if (a.fail === id) throw new Error('no ' + id); return commands[id](...args); } },
    workspace: { getConfiguration: (s) => ({ get: (k) => (s === 'zenMode' && k === 'centerLayout' ? centerLayout : undefined) }) },
    window: { tabGroups: { get all() { return a.groups; }, get activeTabGroup() { return { activeTab: a.groups[a.front].tabs[0] }; },
      onDidChangeTabs: (f) => { const each = (e) => f(e); subs.add(each); return { dispose: () => subs.delete(each) }; }, close: async (t) => a.close(t) } },
  };
  a.close = (t) => { for (const g of a.groups) g.tabs = g.tabs.filter((x) => x !== t); tell([t]); };
  a.move = (t) => { a.groups[1].tabs = a.groups[1].tabs.filter((x) => x !== t); const n = { input: t.input }; a.groups[0].tabs.push(n); tell([t], [n]); };
  a.subs = subs; a.full = createFullScreen({ vscode: a.vscode, log: (e) => a.log.push(e.message) });
  a.look = () => [a.zen, a.expanded, a.centred, !!a.context['agenticWorks.fullScreen']];
  return a;
}
const FULL = [true, 1, false, true], BACK = [false, null, false, false];
const settle = () => new Promise((r) => setTimeout(r, 5));

test('Full Screen: the tab in front alone, over its whole width; Exit puts everything back', async () => {
  const a = area();
  await a.full.enter(); assert.deepStrictEqual(a.look(), FULL);
  await a.full.leave(); assert.deepStrictEqual([a.look(), a.log], [BACK, []]);
});

test('one group: nothing to expand, and still over the whole width', async () => {
  const a = area({ groups: 1 });
  await a.full.enter(); assert.deepStrictEqual(a.look(), [true, null, false, true]);
  await a.full.leave(); assert.deepStrictEqual([a.look(), a.toggles], [BACK, 0]);
});

test('his setting has Zen Mode not centre: nothing is centred by us', async () => {
  const a = area({ centerLayout: false });
  await a.full.enter(); assert.deepStrictEqual(a.look(), FULL);
});

test('in Zen Mode already: Full Screen stays in it, never leaves it', async () => {
  const a = area(); a.zen = true;
  await a.full.enter(); assert.deepStrictEqual(a.look(), FULL);
});

test('expanded by him before: Exit leaves it so', async () => {
  const a = area(); a.expanded = 1;
  await a.full.enter(); assert.deepStrictEqual(a.look(), FULL);
  await a.full.leave(); assert.deepStrictEqual(a.look(), [false, 1, false, false]);
});

test('left VS Code\'s own way, then again: Exit still brings the other groups back', async () => {
  const a = area();
  await a.full.enter(); await a.vscode.commands.executeCommand('workbench.action.exitZenMode');
  await a.full.enter(); assert.deepStrictEqual(a.look(), FULL);
  await a.full.leave(); assert.deepStrictEqual(a.look(), BACK);
});

test('its tab closed: full screen ends; another tab closed, or its own moved to another group: it stays', async () => {
  const a = area(), pic = a.groups[1].tabs[0], other = { input: { uri: PIC2 } }; a.groups[1].tabs.push(other);
  await a.full.enter();
  a.close(other); a.close(CHAT); await settle(); assert.deepStrictEqual(a.look(), FULL);
  a.move(pic); await settle(); assert.deepStrictEqual(a.look(), FULL);
  a.close(a.groups[0].tabs[0]); await settle(); assert.deepStrictEqual([a.look(), a.log], [BACK, []]);
});

test('its tab moved to a group that isn\'t the first, behind another tab there: it stays', async () => {
  const a = area({ groups: 3 }), [pic] = a.groups[2].tabs, moved = { input: pic.input }; a.groups[1].tabs = [{ input: { uri: PIC2 } }];
  await a.full.enter(); a.groups[2].tabs = []; a.groups[1].tabs.push(moved);
  for (const f of [...a.subs]) f({ opened: [moved], closed: [pic], changed: [] });
  await settle(); assert.deepStrictEqual(a.look(), [true, 2, false, true]);
});

test('its tab closed, and VS Code can\'t leave Zen Mode: why in the log', async () => {
  const a = area(); await a.full.enter(); a.fail = 'workbench.action.exitZenMode';
  a.close(a.groups[1].tabs[0]); await settle(); assert.deepStrictEqual(a.log, ['no workbench.action.exitZenMode']);
});

test('several tabs closed at once, its own not the first: full screen ends', async () => {
  const a = area(), pic = a.groups[1].tabs[0], other = { input: { uri: PIC2 } };
  await a.full.enter(); a.groups[1].tabs = [];
  for (const f of [...a.subs]) f({ opened: [], closed: [other, pic], changed: [] });
  await settle(); assert.deepStrictEqual(a.look(), BACK);
});

test('Exit with no full screen of ours (after a reload in Zen Mode): Zen Mode ends, and no group is touched', async () => {
  const a = area(); a.zen = true; a.expanded = 1;
  await a.full.leave(); assert.deepStrictEqual([a.look(), a.toggles], [[false, 1, false, false], 0]);
});

test('a tab with no file in front: in and out, and no other tab\'s closing ends it', async () => {
  const a = area(); a.front = 0;
  await a.full.enter(); a.close({ input: {} }); await settle(); assert.strictEqual(a.zen, true);
  await a.full.leave(); assert.deepStrictEqual(a.look(), BACK);
  await a.full.enter(); a.close(CHAT); await settle(); assert.deepStrictEqual(a.look(), BACK, 'its own does');
});

test('a VS Code that can\'t expand a group, or centre: full screen all the same, and why in the log', async () => {
  for (const id of ['workbench.action.toggleMaximizeEditorGroup', 'workbench.action.toggleCenteredLayout']) {
    const a = area(); a.fail = id;
    await a.full.enter(); assert.deepStrictEqual([a.zen, a.context['agenticWorks.fullScreen'], a.log], [true, true, ['no ' + id]]);
  }
});

test('Full Screen and Exit pressed at once: one after the other', async () => {
  const a = area();
  await Promise.all([a.full.enter(), a.full.leave()]); assert.deepStrictEqual(a.look(), BACK);
});

test('a picture opened from Teams, expanded by its Open: Exit leaves it expanded, and its Close ends both and shows the chat', async () => {
  const a = area(), shown = [], pictures = createPictureTabs({ vscode: a.vscode, log: (e) => a.log.push(e.message) });
  await pictures.open(PIC2, 'viewer', { reveal: () => shown.push(a.look()) }); assert.deepStrictEqual([a.expanded, a.toggles], [1, 1]);
  await a.full.enter(); await a.full.leave(); assert.deepStrictEqual([a.look(), a.toggles], [[false, 1, false, false], 1], 'the two know of each other: no toggle to find out');
  await a.full.enter(); await pictures.close(PIC2); await settle();
  assert.deepStrictEqual([a.look(), shown, a.log], [BACK, [BACK], []], 'the chat once everything is back');
});

test('a picture that Teams expands after a full screen of another: Exit leaves it expanded too', async () => {
  const a = area(), pictures = createPictureTabs({ vscode: a.vscode, log: (e) => a.log.push(e.message) });
  await a.full.enter(); await a.full.leave(); assert.deepStrictEqual(a.look(), BACK);
  await pictures.open(PIC2, 'viewer', null); await a.full.enter(); await a.full.leave();
  assert.deepStrictEqual([a.look(), a.log], [[false, 1, false, false], []]);
});

test('it listens to the tabs while it is on only, once', async () => {
  const a = area(), n = [a.subs.size];
  await a.full.enter(); await a.full.enter(); n.push(a.subs.size); await a.full.leave(); n.push(a.subs.size);
  await a.full.enter(); a.full.dispose(); n.push(a.subs.size); assert.deepStrictEqual(n, [0, 1, 0, 0]);
});
