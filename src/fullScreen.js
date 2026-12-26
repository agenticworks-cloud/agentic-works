'use strict';
// Full screen for the tab in front (note 115): the window fills the screen with that tab alone. VS Code
// lets no extension's page fill the screen by itself, so this is its Zen Mode, with the tab's editor group expanded over
// the others. Leaving it puts both back.
//
// Zen Mode's own command goes either way and doesn't say which, but exitZenMode does nothing outside it: before the
// toggle, it makes sure the toggle turns it on. The buttons (agentic-works.contributes.json) go by VS Code's inZenMode.
const { areaOf } = require('../parts/teams/src/editorArea');

const ON = 'agenticWorks.fullScreen';   // while it is on because of this: Esc leaves it then

function createFullScreen({ vscode, log }) {
  const area = areaOf(vscode);
  const run = (id, ...args) => vscode.commands.executeCommand(id, ...args);
  let on = null;     // { key: the tab's uri, expanded: whether its group was expanded for this }
  let sub = null;   // what tells of its tab's closing, while it is on
  const uriOf = (tab) => (tab && tab.input && tab.input.uri ? tab.input.uri.toString() : '');
  const attempt = async (what) => { try { return await what(); } catch (e) { log(e); return false; } };

  const enter = () => area.inTurn(async () => {
    const { tabGroups } = vscode.window, key = uriOf(tabGroups.activeTabGroup && tabGroups.activeTabGroup.activeTab);
    // left with Esc Esc, VS Code's own way out, the group is still expanded for this
    const before = on && on.expanded, expanded = await attempt(area.expand);
    on = { key, expanded: before || expanded };
    if (!sub) sub = tabGroups.onDidChangeTabs(tabsChanged);
    await run('workbench.action.exitZenMode');
    await run('workbench.action.toggleZenMode');
    await run('setContext', ON, true);
    // Zen Mode centres a lone editor in part of the screen's width, unless his setting says not to
    if (vscode.workspace.getConfiguration('zenMode').get('centerLayout') !== false) await attempt(() => run('workbench.action.toggleCenteredLayout'));
  });
  const leave = () => area.inTurn(async () => {
    const was = on; on = null; dispose();
    await run('setContext', ON, false);
    await run('workbench.action.exitZenMode');
    if (was && was.expanded) await area.bringBack();
  });
  // its tab closed, by its × or any other way, and not only moved to another group: nothing is left to fill the screen
  function tabsChanged(e) {
    if (!on || !e.closed.some((t) => uriOf(t) === on.key)) return;
    if (!vscode.window.tabGroups.all.some((g) => g.tabs.some((t) => uriOf(t) === on.key))) leave().catch(log);
  }
  function dispose() { if (sub) sub.dispose(); sub = null; }
  return { enter, leave, dispose };
}

module.exports = { createFullScreen };
