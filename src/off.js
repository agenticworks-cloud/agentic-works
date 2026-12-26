'use strict';
// A folder VS Code doesn't trust (docs/notes/101, 2026-12-24). VS Code starts Agentic Works there too (`limited` in
// agentic-works.json), and all it does is say that it is off, in a view with a button for VS Code's own page about
// trust (its words are in agentic-works.contributes.json). Once the folder is trusted, the window's start begins, as in
// any other window.
const os = require('node:os');
const { closeInstallNote } = require('./installNote');
const { SideBarMemory } = require('./sideBar');

const OFF = 'agenticWorks.off';            // hides everything else of Agentic Works' (scripts/build-manifest.js)
const NOTICE = 'agenticWorks.offNotice';   // shows the notice's view
const VIEW = 'agenticWorks.notice';
const CONTAINER = 'perch';                 // the AI icon's, where the Sessions view is in a trusted folder
const RECORD = 'agenticWorks.off.last';
const WAIT_MS = 3000;
const TIMERS = { set: setTimeout, clear: clearTimeout };

// One key after the other, so that the AI icon's container always has a view: with none for a moment VS Code takes the
// icon away, and the side bar goes to the Explorer and stays there. The folder may be trusted between the two: what was
// asked for last holds, and the call before it sends nothing more. Returns whether `on` still holds
let wanted;
async function showNotice(vscode, on) {
  wanted = on;
  for (const key of on ? [NOTICE, OFF] : [OFF, NOTICE]) if (wanted === on) await vscode.commands.executeCommand('setContext', key, on);
  return wanted === on;
}

// `state`: the folder's memento; `name`: the product's; `editorActive()`: an editor tab has the focus; `only`: what works
// there all the same, its registrations, gone before `begin()`, the window's start; `timers`: { set(fn, ms), clear(id) }
// (fakes in tests). Returns what the window closing disposes.
function offUntilTrusted({ vscode, state, name, editorActive, only, begin, log, timers = TIMERS }) {
  const memory = new SideBarMemory({ state, key: RECORD, containers: { [VIEW]: CONTAINER }, isOn: () => true, editorActive, log,
    run: (id) => vscode.commands.executeCommand(id), setTimer: timers.set, clearTimer: timers.clear });
  const view = vscode.window.createTreeView(VIEW, { treeDataProvider: { getChildren: () => [], getTreeItem: (e) => e } });
  view.title = `${name} is off`;
  view.onDidChangeVisibility((e) => memory.shown(VIEW, e.visible));
  log(`VS Code doesn't trust this folder: ${name} is off until it does`);

  let others = null;   // the wait for the other extensions: { heard, timer }
  const stop = () => {
    trusted.dispose();
    if (others) { others.heard.dispose(); timers.clear(others.timer); }
    memory.dispose();   // first of all in a window closing: its views hiding say nothing about the person
    for (const d of only) d.dispose();
  };
  const start = () => {
    stop();
    memory.write(undefined);   // a folder that loses its trust later starts afresh
    begin();
  };
  // VS Code says that the folder is trusted, and turns on what it had left off (Claude Code, ChatGPT) a moment later
  // (30 to 200 ms, seen on 1.148). The Agents part looks for those as it starts, so the start waits for them
  const trusted = vscode.workspace.onDidGrantWorkspaceTrust(() => {
    if (others) return;
    others = { heard: vscode.extensions.onDidChange(start), timer: timers.set(start, WAIT_MS) };
  });

  // by itself, unless the person left it for another view, or closed the side bar, in this folder
  showNotice(vscode, true)
    .then((still) => (!still || state.get(RECORD) === 'none' ? undefined : memory.reopen(CONTAINER)))
    .catch((err) => log(`Agentic Works could not show that it is off: ${(err && err.stack) || err}`))
    .then(() => closeInstallNote({ vscode, home: os.homedir(), log }));
  return { dispose: stop };
}

module.exports = { offUntilTrusted, showNotice };
