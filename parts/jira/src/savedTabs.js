'use strict';
// The ticket and page tabs open in this workspace, kept in workspaceState, so that tabs jay's host closed can be opened
// again: Agentic Works closes them when it switches jay off, and closes those VS Code restores while jay is off. After a reload
// VS Code brings a tab back itself, through the serializer, but only as each is shown; `paneled` says VS Code still has
// the tab. One closed by a switch-off has none, and is opened again as soon as jay starts; the others are opened after
// a short wait, unless VS Code shows a tab for them by then.

const RESTORE_GRACE_MS = Number(process.env.JAY_RESTORE_GRACE_MS) > 0 ? Number(process.env.JAY_RESTORE_GRACE_MS) : 4000;   // shortened by tests

/**
 * @param o.state      a Memento (context.workspaceState); without one nothing is kept
 * @param o.key        its key
 * @param o.viewType   the tabs' webview type, to recognise a restored tab that has no page yet
 * @param o.tabGroups  vscode.window.tabGroups, if there is one
 * @param o.graceMs    the wait for VS Code to restore its tabs
 */
function createSavedTabs(o) {
  const state = o.state;
  let entries = (state && Array.isArray(state.get(o.key)) && state.get(o.key)) || [];   // [{ id, data, title, paneled }]
  let closing = false, timer = null, tabsSub = null;
  const save = () => { if (state) state.update(o.key, entries.length ? entries : undefined); };
  const find = (id) => entries.find((e) => e.id === id);

  const ours = (t) => !!(t && t.input && typeof t.input.viewType === 'string' && t.input.viewType.endsWith(o.viewType));

  /** The tabs of this type in every editor group. */
  const inEditor = () => ((o.tabGroups && o.tabGroups.all) || []).flatMap((g) => (g.tabs || []).filter(ours));

  /** The titles of those that have no page yet: the ones VS Code will restore when shown. */
  function waitingTitles(openTitles) {
    const open = openTitles.slice();
    return inEditor().map((t) => t.label).filter((label) => { const i = open.indexOf(label); if (i < 0) return true; open.splice(i, 1); return false; });
  }

  return {
    entries: () => entries.map((e) => Object.assign({}, e)),
    /** A tab has a page: kept, with what reopens it and the title it shows. A page keeps nothing typed over a reload, so
     *  one brought back has no editor open, whatever was told of it before. */
    opened(id, data, title) {
      const e = find(id);
      if (e) Object.assign(e, { data, title, paneled: true, dirty: false }); else entries.push({ id, data, title, paneled: true });
      save();
    },
    retitled(id, title) { const e = find(id); if (e && e.title !== title) { e.title = title; save(); } },
    /** The tab's page has an editor open (or no longer has): kept, so a tab brought back with no page is known to. */
    dirtied(id, on) { const e = find(id); if (e && !!e.dirty !== !!on) { e.dirty = !!on; save(); } },
    /**
     * The tabs of this type in the editor that closeWaiting may close. Ask before opening a tab or showing one again,
     * not after: VS Code reports a new tab in several messages (the tab, then that it is in front, then its panel's
     * column), and until the second it looks like one left waiting. A panel about to be shown again (`shown`) keeps its
     * own tab, the one in front in its column. When it is behind another tab, or its column isn't known yet, its own
     * can't be told from the others, as all are labelled alike: then none may be closed, and those that wait go when
     * the next one opens.
     */
    others(shown) {
      const all = inEditor();
      if (!shown) return all;
      const own = shown.visible && all.find((t) => t.isActive && t.group.viewColumn === shown.viewColumn);
      return own ? all.filter((t) => t !== own) : [];
    },
    /**
     * One ticket tab, and one page tab, at a time (note 410, "The ticket tab"; as Email's, note 320): the tabs of this
     * type VS Code brought back after a reload but hasn't shown, which have no page to close, are closed in the editor:
     * `tabs`, what others() gave before the one kept was opened or shown. None is while an entry, with a page or
     * without, may have an editor open: which tab is which is a guess, and a wrong one would cost what was typed. The
     * caller closes its own pages with none first.
     */
    closeWaiting(isOpen, tabs) {
      if (entries.some((e) => e.dirty)) return;
      // the entries with no page go too, so that none is opened again after the wait
      const left = entries.filter((e) => isOpen(e.id));
      if (left.length !== entries.length) { entries = left; save(); }
      for (const t of tabs) Promise.resolve().then(() => o.tabGroups.close(t)).catch(() => { /* already closed */ });
    },
    /** The user closed the tab (not the window, nor a switch-off): it is forgotten. */
    closed(id) {
      if (closing || !find(id)) return;
      entries = entries.filter((e) => e.id !== id);
      save();
    },
    /** Switched off with the window open: every tab closes (closeTabs), and is kept as having no tab to come back. */
    switchOff(closeTabs) {
      clearTimeout(timer);
      for (const e of entries) e.paneled = false;
      save();
      closing = true;
      closeTabs();
    },
    /** The window is closing: the tabs go with it, and are kept. */
    windowClosing() { clearTimeout(timer); closing = true; },
    /** The part stops: no more watching the tabs. */
    dispose() { clearTimeout(timer); if (tabsSub) tabsSub.dispose(); tabsSub = null; },
    /**
     * Called at activate. An entry with no tab to come back is opened at once; the others after the wait, unless their
     * page came back or a tab for them is still waiting to be shown.
     * @param r.isOpen(id), r.open(entry), r.openTitles()   the titles of the tabs that have a page
     */
    restore(r) {
      // a tab VS Code brought back but never showed has no page, so no dispose of its own tells of its closing: the
      // user closing it is seen here, by its title, and its entry goes
      if (o.tabGroups && o.tabGroups.onDidChangeTabs && !tabsSub) {
        tabsSub = o.tabGroups.onDidChangeTabs((ev) => {
          if (closing) return;
          let changed = false;
          for (const t of (ev && ev.closed) || []) {
            if (!ours(t)) continue;
            const i = entries.findIndex((e) => e.title === t.label && !r.isOpen(e.id));
            if (i >= 0) { entries.splice(i, 1); changed = true; }
          }
          if (changed) save();
        });
      }
      for (const e of entries.slice()) if (!e.paneled && !r.isOpen(e.id)) r.open(e);
      if (!entries.some((e) => e.paneled && !r.isOpen(e.id))) return;
      timer = setTimeout(() => {
        timer = null;
        if (closing) return;
        const waiting = waitingTitles(r.openTitles());
        for (const e of entries.slice()) {
          if (r.isOpen(e.id)) continue;
          const i = waiting.indexOf(e.title);
          if (i >= 0) waiting.splice(i, 1); else r.open(e);
        }
      }, o.graceMs > 0 ? o.graceMs : RESTORE_GRACE_MS);
      if (timer.unref) timer.unref();
    },
  };
}

module.exports = { createSavedTabs, RESTORE_GRACE_MS };
