'use strict';
// The thread tabs open in this workspace, kept in workspaceState, so that tabs the host closed can be opened
// again: Agentic Works closes them when it switches Email off, and closes those VS Code restores while Email is off. After a
// reload VS Code brings a tab back itself, through the serializer, but only as each is shown; `paneled` says VS Code
// still has the tab. One closed by a switch-off has none, and is opened again as soon as Email starts; the others are
// opened after a short wait, unless VS Code shows a tab for them by then.

const RESTORE_GRACE_MS = Number(process.env.PIGEON_RESTORE_GRACE_MS) > 0 ? Number(process.env.PIGEON_RESTORE_GRACE_MS) : 4000;   // shortened by tests

// A tab's label ends in DRAFT while its page has a typed, unsent draft: a character that shows as nothing. VS Code
// keeps a tab's label over a reload, with what its page kept, the draft too, and of a tab it brought back and hasn't
// shown the label is all it tells: so one with a draft is known, though all read alike (note 320, "A draft in a waiting
// tab"). Versions before that mark kept the word of a draft in the saved list alone, by its thread. Until such a draft
// has been seen (`unseen`), the label of a tab without one ends in CLEAN, which shows as nothing too: a tab with neither
// mark is from before, and may be the one.
const DRAFT = '\u2060', CLEAN = '\u2063';
const marked = (label) => label.endsWith(DRAFT) || label.endsWith(CLEAN);
const titleIn = (label) => (marked(label) ? label.slice(0, -1) : label);

/**
 * @param o.state      a Memento (context.workspaceState); without one nothing is kept
 * @param o.key        its key
 * @param o.viewType   the tabs' webview type, to recognise a restored tab that has no page yet
 * @param o.tabGroups  vscode.window.tabGroups, if there is one
 * @param o.graceMs    the wait for VS Code to restore its tabs
 */
function createSavedTabs(o) {
  const state = o.state, UNSEEN = o.key + '.unseen';
  const kept = (key) => { const list = state && state.get(key); return Array.isArray(list) ? list : []; };
  const without = ({ dirty, ...e }) => e;   // an entry's `dirty` is the word of the page its tab has now: not kept
  // the threads whose draft, left by a version before the marks, he hasn't seen since
  const unseen = new Set([...kept(UNSEEN), ...kept(o.key).filter((e) => e.dirty).map((e) => e.id)]);
  let entries = kept(o.key).map(without);   // [{ id, data, title, paneled }]
  let closing = false, timer = null, tabsSub = null;
  function save() {
    if (!state) return;
    state.update(o.key, entries.length ? entries.map(without) : undefined);
    state.update(UNSEEN, unseen.size ? [...unseen] : undefined);
  }
  const find = (id) => entries.find((e) => e.id === id);

  const ours = (t) => !!(t && t.input && typeof t.input.viewType === 'string' && t.input.viewType.endsWith(o.viewType));

  /** The tabs of this type in every editor group. */
  const inEditor = () => ((o.tabGroups && o.tabGroups.all) || []).flatMap((g) => (g.tabs || []).filter(ours));

  /** The titles of those that have no page yet: the ones VS Code will restore when shown. */
  function waitingTitles(openTitles) {
    const open = openTitles.map(titleIn);
    return inEditor().map((t) => titleIn(t.label)).filter((label) => { const i = open.indexOf(label); if (i < 0) return true; open.splice(i, 1); return false; });
  }

  return {
    entries: () => entries.map((e) => Object.assign({}, e)),
    /** A tab has a page: kept, with what reopens it and the title it shows. */
    opened(id, data, title) {
      const e = find(id);
      if (e) Object.assign(e, { data, title, paneled: true }); else entries.push({ id, data, title, paneled: true });
      save();
    },
    retitled(id, title) { const e = find(id); if (e && e.title !== title) { e.title = title; save(); } },
    /** The tab's page has a typed, unsent draft (or no longer has). */
    dirtied(id, on) { const e = find(id); if (e) e.dirty = !!on; },
    /** The label of a tab with a page, which has a typed, unsent draft or none. */
    label: (title, draft) => title + (draft ? DRAFT : unseen.size ? CLEAN : ''),
    /** VS Code brought a page back with a draft, in a tab with this label. */
    draftBack(id, label) { if (!marked(label) && unseen.delete(id)) save(); },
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
     * One thread tab at a time (note 320): the tabs of this type VS Code brought back after a reload but hasn't shown,
     * which have no page to close, are closed in the editor: `tabs`, what others() gave before the one kept was opened
     * or shown. One whose label tells of a draft stays, and while one from before the marks is unseen, so does each tab
     * with neither. None goes while an open page has a draft: its own tab's label may not tell of it yet, which tab is
     * which is a guess, and a wrong one would cost the draft. The caller closes its own pages with none first.
     */
    closeWaiting(isOpen, tabs) {
      if (entries.some((e) => e.dirty)) return;
      if (inEditor().every((t) => marked(t.label))) unseen.clear();   // no tab is left from before the marks
      entries = entries.filter((e) => isOpen(e.id));   // those with no page go too, so none is opened again after the wait
      save();
      const closes = (t) => !t.label.endsWith(DRAFT) && (marked(t.label) || !unseen.size);
      for (const t of tabs) if (closes(t)) Promise.resolve().then(() => o.tabGroups.close(t)).catch(() => { /* already closed */ });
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
    /**
     * The mailbox the tabs showed is no longer this window's: every entry is forgotten, and the tabs of this type VS Code
     * brought back but hasn't shown, which have no page to close, are closed in the editor. Those with a page are
     * closed by their owner first; one still listed here as it goes is closed again, which does nothing or fails. Each
     * is closed on its own, so that one already gone doesn't keep the others open.
     */
    forgetAll() {
      clearTimeout(timer); timer = null;
      entries = []; unseen.clear();
      save();
      if (!(o.tabGroups && o.tabGroups.close)) return;
      for (const g of o.tabGroups.all || []) {
        for (const t of g.tabs || []) if (ours(t)) Promise.resolve().then(() => o.tabGroups.close(t)).catch(() => { /* already closed */ });
      }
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
            const i = entries.findIndex((e) => e.title === titleIn(t.label) && !r.isOpen(e.id));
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
