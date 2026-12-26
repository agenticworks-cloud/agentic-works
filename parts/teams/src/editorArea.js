'use strict';
// The editor area with one group expanded over the others, as a double-click on a tab does, and the others brought back.
// One for the window, so that those who use it (pictureTab.js; the app's src/fullScreen.js) take turns and know what the
// other did.
//
// VS Code has one command for both ways, and doesn't tell an extension which way it is. Its layout does: expanded, a
// group reads as large as the whole area while the hidden ones keep the size they had, so the sizes add up to more. What
// a toggle did is told by comparing them before and after, and one that went the wrong way is undone.
const TOGGLE = 'workbench.action.toggleMaximizeEditorGroup';
const areas = new WeakMap();   // vscode -> its area

/** How many groups a layout (vscode.getEditorLayout) has, and what its sizes add up to, groups inside groups too. */
function total(layout) {
  const t = { groups: 0, size: 0 };
  const add = (list) => { for (const g of list || []) { t.size += Number(g.size) || 0; if (g.groups) add(g.groups); else t.groups++; } };
  add(layout && layout.groups);
  return t;
}

function areaOf(vscode) {
  if (!areas.has(vscode)) areas.set(vscode, createArea(vscode));
  return areas.get(vscode);
}

function createArea(vscode) {
  let ours = null;              // the area as expand() left it: the sizes before and after; null when it didn't
  let last = Promise.resolve();
  const measure = async () => total(await vscode.commands.executeCommand('vscode.getEditorLayout'));
  const toggle = async () => { await vscode.commands.executeCommand(TOGGLE); return (await measure()).size; };
  return {
    /** One at a time: a toggle is only told by the sizes around it. */
    inTurn(run) { const p = last.then(run); last = p.catch(() => {}); return p; },
    settled: () => last,
    /** The group in front over the others. True when this did it, and not when it was so already or there is one group. */
    async expand() {
      const { groups, size } = await measure();
      if (groups < 2 || (ours && size === ours.expanded)) return false;
      const after = await toggle();
      if (after > size) { ours = { back: size, expanded: after }; return true; }
      if (after < size) {   // it was expanded, by him or by an expand before a resize: as it was
        await toggle();
        if (ours) ours = { back: after, expanded: size };
      }
      return false;
    },
    /** The others back, if expand() hid them and he hasn't brought them back himself. */
    async bringBack() {
      const was = ours; ours = null;
      if (!was) return;
      const { groups, size } = await measure();
      if (groups < 2 || size === was.back) return;
      if (await toggle() > size) await toggle();
    },
  };
}

module.exports = { areaOf, total };
