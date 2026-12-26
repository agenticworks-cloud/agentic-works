'use strict';
// A picture opened from a chat, in a tab of VS Code's image preview (note 310, "Images and files"): its editor group
// expands over the others, as a double-click on its tab does, and they come back as it closes, by its Close (in the tab
// bar, chirp.closePicture) or by its own ×.
// How a group is expanded, and the others brought back, is editorArea.js.
const { areaOf } = require('./editorArea');

function createPictureTabs({ vscode, log }) {
  const tabGroups = vscode.window.tabGroups;
  const pictures = new Map();   // the pictures opened here and not closed yet: their uri -> the chat's panel
  const area = areaOf(vscode);

  const uriOf = (tab) => (tab && tab.input && tab.input.uri ? tab.input.uri.toString() : '');
  const closed = (key) => (pictures.delete(key) ? area.inTurn(area.bringBack).catch(log) : area.settled());
  const sub = tabGroups.onDidChangeTabs((e) => { for (const t of e.closed) closed(uriOf(t)); });

  return {
    /** Shows `file` with `viewer`, expanded; `panel` is the chat it is from. Rejects when VS Code can't show it. */
    open: (file, viewer, panel) => area.inTurn(async () => {
      await vscode.commands.executeCommand('vscode.openWith', file, viewer);
      pictures.set(file.toString(), panel);
      try { await area.expand(); } catch (e) { log(e); }
    }),
    /** Its Close: the tab closes, the other groups come back, and the chat it is from is shown. */
    async close(file) {
      const key = file ? file.toString() : uriOf(tabGroups.activeTabGroup && tabGroups.activeTabGroup.activeTab);
      const tab = key && tabGroups.all.flatMap((g) => g.tabs).find((t) => uriOf(t) === key);
      if (!tab) return;
      const panel = pictures.get(key);
      await tabGroups.close(tab);
      await closed(key);   // told by its closing or not yet, once
      await area.settled();
      if (panel) try { panel.reveal(); } catch (e) { /* the chat's tab is closed */ }
    },
    dispose() { sub.dispose(); },
  };
}

module.exports = { createPictureTabs };
