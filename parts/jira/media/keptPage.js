// What the page of an item's tab holds, kept where it outlasts the page (note 320, "After the extensions restart"). VS Code
// keeps a page's state in its tab over a reload of the window, for the next page made there. But once the extensions have
// restarted, the page stays in its tab, heard by nobody, and VS Code never sets another there. So what it holds is written
// down in the window too, under its kind and its tab's title, where the page of a new tab that takes its place reads it.
// The window keeps that while it is open, over a reload too. That there is unsent text is marked, without the text, where
// every window can read it, and VS Code keeps it when it quits: another item's page, which may be in another window, or be
// opened after that, then knows this tab is to stay. Where either is refused, nothing else changes.
//
// Email, Teams and Jira have a copy each, all alike (test/itemTabs.test.js), as of what the host has for these tabs
// (src/itemTabs.js and savedTabs.js).
(function () {
  'use strict';
  const { kind, here, tab, was } = document.body.dataset;
  // `here` is the kind's own word in this workspace. The names are those of 1.1.57's email pages: the update from it can
  // leave some of them in their tabs, for these to read.
  const WRITTEN = `${kind}:`, UNSENT = `${kind.split('.')[0]}.unsent:${here}:`;

  // The first page of a tab on its way to the place of the one titled `was`: what that one's page wrote down becomes its
  // own tab's, for the item's page, set here next, and the host is told it.
  if (was !== undefined) {
    const vscode = acquireVsCodeApi();
    let state = null;
    try { state = JSON.parse(sessionStorage.getItem(WRITTEN + was)); } catch (_) { /* the window keeps nothing for its pages */ }
    if (state) vscode.setState(state);
    vscode.postMessage({ type: 'was', state });
    return;
  }

  /**
   * @param vscode         the page's acquireVsCodeApi()
   * @param unsent(state)  whether what a page of this kind held has unsent text in it
   * @returns { state, keep(state), typed() }: what the page kept, when it is one that comes back; what it holds from now
   *          on; and the titles of the tabs whose pages hold unsent text
   */
  self.keepPage = (vscode, unsent) => {
    /** One whose words can't be read is taken for one with unsent text: it stays. */
    const holds = (read) => { try { return unsent(read()); } catch (_) { return true; } };
    function writeDown(state) {
      const put = (storage, key, value) => {
        try { if (value) return storage().setItem(key, value); } catch (_) { /* refused, or no room: what was there before it goes too */ }
        try { storage().removeItem(key); } catch (_) { /* refused */ }
      };
      put(() => sessionStorage, WRITTEN + tab, state && JSON.stringify(state));
      put(() => localStorage, UNSENT + tab, state && holds(() => state) && '1');
    }
    const kept = vscode.getState();
    writeDown(kept);   // with none, what an earlier tab of this title left goes
    return {
      state: kept,
      keep(state) { vscode.setState(state); writeDown(state); },
      /** The workspace's by their marks, and this window's by what they wrote down in it. A folder added to the workspace
       *  gives it another word (`here`), and restarts the extensions too: the marks its tabs were left with can't be found
       *  then. */
      typed() {
        const titles = (storage, prefix, has) => {
          try {
            return Object.keys(storage()).filter((key) => key.startsWith(prefix) && has(storage().getItem(key))).map((key) => key.slice(prefix.length));
          } catch (_) { return []; /* refused */ }
        };
        return [...new Set([...titles(() => localStorage, UNSENT, Boolean),
          ...titles(() => sessionStorage, WRITTEN, (state) => holds(() => JSON.parse(state)))])];
      },
    };
  };
})();
