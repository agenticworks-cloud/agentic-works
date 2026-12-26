'use strict';
// The tabs of one kind, one for each item opened (an email thread, a chat, a ticket, a page): how one opens, how one comes
// back after a reload, and how a new one takes the place of a tab left as the extensions restarted (note 320, "The thread
// tab" and "After the extensions restart"). Which tabs there are, and which close, is savedTabs.js's; what a page keeps
// and writes down, media/keptPage.js's. Email, Teams and Jira have a copy each of the three, all alike
// (test/itemTabs.test.js).

const crypto = require('node:crypto');

/** Text for a page's attribute, in double quotes. */
const attr = (s) => String(s).replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');

/**
 * @param o.vscode
 * @param o.viewType   the tabs' webview type
 * @param o.kind       their label: one tab per kind, so it names the kind, and the page says which item it shows
 * @param o.icon()     optional: their icon
 * @param o.media()    the folder (a Uri) with keptPage.js in it
 * @param o.roots()    what their pages may load
 * @param o.tabs       the owner's Map of the open ones: an item's id -> its tab, with at least { id, panel, title, dirty },
 *                     and { editing } where an editor can be open in it with nothing typed yet
 * @param o.saved      savedTabs.js's for them; optional
 * @param o.attach(panel, item, title)  makes the panel the item's tab: puts it in `tabs`, sets its page, whose body has
 *                     attributes(title), and returns it. An item is { id, data }: what `tabs` and the saved list have it
 *                     by, and what opens it
 * @param o.itemIn(state)          the item whose page kept `state`, or null
 * @param o.draftIn(state, id)     whether that page has unsent text
 * @param o.stateOf(entry)         what a page keeps at least of an item in the saved list
 * @param o.canRead()              whether there is what the items are read with (a sign-in)
 * @param o.refused(state)         optional: whether what the page kept isn't this window's to show (another account's)
 */
function createItemTabs(o) {
  const { tabs, saved } = o;
  const coming = new Map();   // panel -> its title: the new tabs on their way to a left one's place (bringBack)

  /** The own titles (savedTabs.js ownTitle) of the tabs with a page here, and of those on their way to a left one's place. */
  const openTitles = () => [...[...tabs.values()].map((tab) => tab.title), ...coming.values()];

  /** A title of its own for a tab; `label`: of one VS Code brought back. */
  const ownTitle = (label) => (saved ? saved.ownTitle(o.kind, openTitles(), label) : o.kind);

  const newPanel = (title, where) => o.vscode.window.createWebviewPanel(o.viewType, title, where,
    { enableScripts: true, retainContextWhenHidden: true, localResourceRoots: o.roots() });

  /** The tab's page has unsent text, or no longer has any: its label tells, for after a reload. */
  function unsent(tab, on) {
    tab.dirty = on;
    tab.panel.title = saved ? saved.label(tab.title, on) : tab.title;
    if (saved) saved.dirtied(tab.id, on);
  }

  /** A panel becomes the item's tab, by its own title. `draft`: its page, back after a reload, kept unsent text, and has
   *  yet to load and say so. */
  function attach(panel, item, title, draft = false) {
    if (o.icon) panel.iconPath = o.icon();
    const tab = o.attach(panel, item, title);
    if (saved) saved.opened(item.id, item.data, title);
    unsent(tab, draft);   // the label too: VS Code brings a panel back with its last one
    return tab;
  }

  /** The new tabs on their way to a left one's place go. That one is still there, to come back as he turns to it. */
  function callOff() { for (const panel of [...coming.keys()]) panel.dispose(); }

  // One tab of the kind at a time: opening another closes the ones with no unsent text, so tabs don't pile up. A tab whose
  // page has some (tab.dirty, reported by the page) stays, so nothing half-written is thrown away; so does one with an
  // editor open in it (tab.editing). Those with no page here (brought back after a reload and not shown yet, or left as
  // the extensions restarted) go too, but those with unsent text, and none while an open tab has some: `others`, listed
  // before the new tab opens (savedTabs.js). They go once a page has said which have unsent text (typed).
  function closeOthers(keep, others) {
    callOff();
    for (const [id, tab] of [...tabs]) if (id !== keep && !tab.dirty && !tab.editing) tab.panel.dispose();
    if (saved) saved.closeWaiting((id) => tabs.has(id), others);
  }

  /** The item's tab opens, or comes to the front. `preserveFocus`: opened again from the saved list, not by the user. */
  function open(id, data, { preserveFocus = false } = {}) {
    const tab = tabs.get(id);
    const others = saved && saved.others(tab && tab.panel);
    if (tab) {
      tab.panel.reveal();
      if (!preserveFocus) {
        closeOthers(id, others);
        Promise.resolve(tab.panel.webview.postMessage({ type: 'typed' })).catch(() => { /* gone meanwhile */ });   // a new page says so as it loads
      }
      return tab;
    }
    const where = preserveFocus ? { viewColumn: o.vscode.ViewColumn.Active, preserveFocus: true } : o.vscode.ViewColumn.Active;
    const title = ownTitle();
    const made = attach(newPanel(title, where), { id, data }, title);
    if (!preserveFocus) closeOthers(id, others);
    return made;
  }

  /** VS Code brings back a tab after a reload, as it is shown: the page kept which item it was, and what he had typed. Or
   *  a new tab takes the place of one left as the extensions restarted, `label` that one's (bringBack): false when that
   *  one stays, its item not known, or with unsent text while the tab he opened its item in again has some too. */
  function restore(panel, state, label = panel.title) {
    const item = o.itemIn(state);
    if (!item) { panel.dispose(); return false; }
    // he may have opened the item again from the list before he showed this tab: one tab stays, the one with unsent text;
    // the other when neither has any, or both (what he typed last is there)
    const open = tabs.get(item.id), draft = o.draftIn(state, item.id);
    if (saved) saved.pageBack(item.id, label, draft);
    if (open && (open.dirty || !draft)) { panel.dispose(); return !draft; }
    if (o.refused && o.refused(state)) {
      panel.dispose();
      if (saved && !open) saved.closed(item.id);
      return true;
    }
    if (open) open.panel.dispose();
    attach(panel, item, ownTitle(panel.title), draft);
    return true;
  }

  /**
   * A tab left as the extensions restarted (savedTabs.js restore's r.back): its page is still in it, heard by nobody, and
   * VS Code won't give it to its part again. A new tab opens in its column, whose first page (keptPage.js) reads what the
   * left one's wrote down in the window, his typing since too; with nothing there, it is the item the saved list has for
   * it. It then becomes that item's tab, and the left one closes. With neither, the new one goes, and the left one stays
   * as it is.
   * @returns the new tab's title; null while there is nothing to read its item with: the left one stays till there is
   */
  function bringBack(left) {
    if (!o.canRead()) return null;
    const title = ownTitle(), panel = newPanel(title, { viewColumn: left.viewColumn, preserveFocus: true });
    if (o.icon) panel.iconPath = o.icon();
    coming.set(panel, title);
    panel.onDidDispose(() => { if (coming.delete(panel)) left.again(); });
    const sub = panel.webview.onDidReceiveMessage(({ state }) => {   // its one word
      sub.dispose(); coming.delete(panel);
      const was = state || (left.entry && o.stateOf(left.entry));
      if (!left.there()) panel.dispose(); else if (restore(panel, was, left.label)) left.close();
    });
    const nonce = crypto.randomBytes(16).toString('base64');
    const js = panel.webview.asWebviewUri(o.vscode.Uri.joinPath(o.media(), 'keptPage.js'));
    panel.webview.html = `<!doctype html><html><head><meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'nonce-${nonce}';"></head><body data-kind="${attr(o.viewType)}" data-was="${attr(left.title)}"><script nonce="${nonce}" src="${js}"></script></body></html>`;
    return title;
  }

  function closeAll() {
    callOff();
    for (const tab of [...tabs.values()]) tab.panel.dispose();
  }

  return {
    open, restore, bringBack, openTitles, unsent, callOff, closeAll,
    /** What the body of the page in the tab with this title needs for keptPage.js. */
    attributes: (title) => `data-kind="${attr(o.viewType)}" data-tab="${attr(title)}" data-here="${attr(saved ? saved.here : '')}"`,
    /** A page's word on whose pages hold unsent text, by their tabs' titles, his typing since the extensions restarted too. */
    typed(titles) { if (saved) saved.closeLeaving(Array.isArray(titles) ? titles : [], openTitles()); },
    /** As the part starts: a tab closed as it was switched off is opened again, and one VS Code didn't bring back; one
     *  left in a window that stayed, as the extensions restarted, comes back in a new tab. */
    start() {
      saved.restore({
        isOpen: (id) => tabs.has(id),
        open: (entry) => { const item = o.itemIn(o.stateOf(entry)); if (item) open(item.id, item.data, { preserveFocus: true }); },
        openTitles, back: bringBack,
      });
    },
    /** What the tabs showed is no longer this window's (Sign Out, another account): every one closes and is forgotten, so
     *  none comes back after a reload or a switch-on; those with no page here too. */
    dropAll() { closeAll(); if (saved) saved.forgetAll(); },
  };
}

module.exports = { createItemTabs, attr };
