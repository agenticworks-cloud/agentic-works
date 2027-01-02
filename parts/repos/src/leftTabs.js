'use strict';
// The repos' and the workspaces' tabs that have no page here (note 520, "After the extensions restart"). One that
// waits since the window was loaded again is given its page by VS Code as it is shown. One left as VS Code restarted
// the extensions, which an update asks for, never is: the window stayed, and the tab with the page it had, which
// nobody hears any more. To the part the two look alike, but that the second has been in front of its column for a
// while. So a new tab then takes its place. The chats', emails' and tickets' tabs do that in another way, as what he
// typed may be in them (savedTabs.js in their parts).

const LEFT_MS = 1000;   // that while: a tab that waits is given its page within 0.25 s (note 320)

/** Whether a tab of the editor is of this webview type: VS Code puts a prefix in front of it. */
const isOf = (t, viewType) => !!(t && t.input && typeof t.input.viewType === 'string' && t.input.viewType.endsWith(viewType));

/** The editor's tabs of a webview type, each with its column, and whether that is the one he works in. */
function tabsOf(vscode, viewType) {
  const tg = vscode.window.tabGroups;
  return ((tg && tg.all) || []).flatMap((g) => (g.tabs || []).filter((t) => isOf(t, viewType)).map((tab) => ({ tab, column: g.viewColumn, active: !!g.isActive })));
}

/** Tabs with no page here close, a new one having their place; the cursor stays where it is. */
async function closeTabs(vscode, tabs) {
  try { await vscode.window.tabGroups.close(tabs.map((t) => t.tab), true); } catch (_) { /* one that waits closes itself once shown */ }
}

/**
 * Follows the tabs in front of their columns that have no page here: `back` is called for each still without one after
 * that while, and again only once he has turned to another tab and back.
 * @param o.of    (label) => what the tab of that name is of, or null for one with its page, or a name that says nothing
 * @param o.back  (of, { tab, column, active }) puts a new tab in the place of that one
 */
function followLeft({ vscode, viewType, of, back }) {
  const tg = vscode.window.tabGroups;
  const waits = new Map();   // what a tab in front is of → the timer of its wait
  const inFront = () => tabsOf(vscode, viewType).filter((t) => t.tab.isActive).map((t) => ({ ...t, of: of(t.tab.label) })).filter((t) => t.of);
  function look() {
    const now = inFront().map((t) => t.of);
    for (const [its, timer] of waits) if (!now.includes(its)) { clearTimeout(timer); waits.delete(its); }
    for (const its of now) {
      if (!waits.has(its)) waits.set(its, setTimeout(() => { const left = inFront().find((t) => t.of === its); if (left) back(its, left); }, LEFT_MS));
    }
  }
  // as the extensions start VS Code may tell of the tabs after this, in a word on their columns alone
  const subs = ['onDidChangeTabs', 'onDidChangeTabGroups'].filter((on) => tg && typeof tg[on] === 'function').map((on) => tg[on](look));
  look();
  return { dispose() { for (const s of subs) s.dispose(); for (const timer of waits.values()) clearTimeout(timer); } };
}

module.exports = { isOf, tabsOf, closeTabs, followLeft };
