'use strict';
// What Add to Window does beside adding the folder, where VS Code starts the window's extensions again for it (note 510,
// "Add to Window"). The window's tabs stay then, and nobody hears them any more. And a window of one folder, or of none,
// is a new workspace to VS Code from then on, with nothing of what the extensions kept of it, such as the accounts that
// the repos' tabs read with. So these are written where every window reads, with the folders that the window is to
// have. The extensions take them as they start in a window of those, and load that window again, which gives its tabs
// their pages back. However late they start: VS Code may ask first whether it is to trust the folder, and starts them in
// a window that it doesn't trust only once it does. Over SSH VS Code has loaded it again by itself. In a browser there is
// nothing to do: a new workspace begins with no tabs there, and one that gets its first folder is loaded again, and has
// its own accounts.
const { TABS_KEY } = require('./repoPanel.js');

const KEY = 'gannet.added.v1';   // in globalState: { folders, accounts }, of the last yes

function createAddedFolder({ vscode, context, log }) {
  const { globalState, workspaceState } = context;
  return {
    /** Before the folder is added: `folders`, those the window is to have, as Uris. None: VS Code didn't add it. */
    async leave(folders) {
      if (vscode.env.uiKind === vscode.UIKind.Web) return;
      const left = folders && { folders: folders.map(String), accounts: workspaceState.get(TABS_KEY) };
      try { await globalState.update(KEY, left); } catch (e) { log(e); }
    },
    /** As the extensions start, before the repos' tabs come back: what was left for this window, if anything was.
     *  Answers whether the window is about to be loaded again: a tab made meanwhile wouldn't come back then. */
    async take() {
      const left = globalState.get(KEY), here = (vscode.workspace.workspaceFolders || []).map((f) => String(f.uri));
      if (!left || JSON.stringify(left.folders) !== JSON.stringify(here)) return false;
      try {   // both written down before the window goes, and first that it was taken, so that it's loaded again once
        await globalState.update(KEY, undefined);
        // a workspace that only got its first folder is the same one to VS Code, and has its own accounts
        if (workspaceState.get(TABS_KEY) === undefined) await workspaceState.update(TABS_KEY, left.accounts);
      } catch (e) { log(e); return false; }
      if (vscode.env.remoteName) return false;
      Promise.resolve(vscode.commands.executeCommand('workbench.action.reloadWindow')).catch(log);
      return true;
    },
  };
}

module.exports = { createAddedFolder };
