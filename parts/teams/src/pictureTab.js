'use strict';
// A picture opened from a chat, in a tab of VS Code's image preview (note 310, "Images and files"): its editor group
// expands over the others, as a double-click on its tab does, and they come back as it closes, by its Close (in the tab
// bar, chirp.closePicture) or by its own ×.
//
// VS Code has one command for both ways, and doesn't tell an extension which way it is. Its layout does: expanded, a
// group reads as large as the whole area while the hidden ones keep the size they had, so the sizes add up to more. What
// a toggle did is told by comparing them before and after, and one that went the wrong way is undone.
const TOGGLE = 'workbench.action.toggleMaximizeEditorGroup';

/** How many groups a layout (vscode.getEditorLayout) has, and what its sizes add up to, groups inside groups too. */
function total(layout) {
  const t = { groups: 0, size: 0 };
  const add = (list) => { for (const g of list || []) { t.size += Number(g.size) || 0; if (g.groups) add(g.groups); else t.groups++; } };
  add(layout && layout.groups);
  return t;
}

function createPictureTabs({ vscode, log }) {
  const tabGroups = vscode.window.tabGroups;
  const pictures = new Map();   // the pictures opened here and not closed yet: their uri -> the chat's panel
  let ours = null;              // the area as an Open expanded it: the sizes before and after; null when none did
  let last = Promise.resolve();
  /** One at a time: a toggle is only told by the sizes around it. */
  const inTurn = (run) => { const p = last.then(run); last = p.catch(() => {}); return p; };
  const measure = async () => total(await vscode.commands.executeCommand('vscode.getEditorLayout'));
  const toggle = async () => { await vscode.commands.executeCommand(TOGGLE); return (await measure()).size; };

  async function expand() {
    const { groups, size } = await measure();
    if (groups < 2 || (ours && size === ours.expanded)) return;
    const after = await toggle();
    if (after > size) ours = { back: size, expanded: after };
    else if (after < size) {   // it was expanded, by him or by an Open before a resize: as it was
      await toggle();
      if (ours) ours = { back: after, expanded: size };
    }
  }

  async function bringBack() {
    const was = ours; ours = null;
    if (!was) return;
    const { groups, size } = await measure();
    if (groups < 2 || size === was.back) return;   // he brought them back himself
    if (await toggle() > size) await toggle();
  }

  const uriOf = (tab) => (tab && tab.input && tab.input.uri ? tab.input.uri.toString() : '');
  const closed = (key) => (pictures.delete(key) ? inTurn(bringBack).catch(log) : last);
  const sub = tabGroups.onDidChangeTabs((e) => { for (const t of e.closed) closed(uriOf(t)); });

  return {
    /** Shows `file` with `viewer`, expanded; `panel` is the chat it is from. Rejects when VS Code can't show it. */
    open: (file, viewer, panel) => inTurn(async () => {
      await vscode.commands.executeCommand('vscode.openWith', file, viewer);
      pictures.set(file.toString(), panel);
      try { await expand(); } catch (e) { log(e); }
    }),
    /** Its Close: the tab closes, the other groups come back, and the chat it is from is shown. */
    async close(file) {
      const key = file ? file.toString() : uriOf(tabGroups.activeTabGroup && tabGroups.activeTabGroup.activeTab);
      const tab = key && tabGroups.all.flatMap((g) => g.tabs).find((t) => uriOf(t) === key);
      if (!tab) return;
      const panel = pictures.get(key);
      await tabGroups.close(tab);
      await closed(key);   // told by its closing or not yet, once
      await last;
      if (panel) try { panel.reveal(); } catch (e) { /* the chat's tab is closed */ }
    },
    dispose() { sub.dispose(); },
  };
}

module.exports = { createPictureTabs, total };
