'use strict';
// The tabs of one kind open in this workspace (itemTabs.js), kept in workspaceState, so that tabs the host closed can be
// opened again: Agentic Works closes them when it switches their part off, and closes those VS Code restores while the
// part is off. After a reload VS Code brings a tab back itself, through the serializer, but only as each is shown;
// `paneled` says VS Code still has the tab. One closed by a switch-off has none, and is opened again as soon as the part
// starts; the others are opened after a short wait, unless VS Code shows a tab for them by then.
//
// When the extensions restart and the window stays, VS Code leaves each tab in the editor with the page it had. Nobody
// hears that page any more, and VS Code never gives it to the part again. The part sees a tab like one that waits, but
// for this: it has no page though it has been in front for a while. A new tab then takes its place (note 320, "After the
// extensions restart"). Email, Teams and Jira have a copy each of this file, all alike (test/itemTabs.test.js).

const crypto = require('node:crypto');

const GRACE = Number(process.env.AGENTIC_WORKS_RESTORE_GRACE_MS);   // shortened by tests
const RESTORE_GRACE_MS = GRACE > 0 ? GRACE : 4000;
const HAND_OVER_MS = 1000;   // that while: VS Code gives a tab that waits its page within 0.25 s, all of Agentic Works starting

// A tab's label ends in DRAFT while its page has unsent text: a character that shows as nothing. VS Code keeps a tab's
// label over a reload, with what its page kept, the text too, and of a tab it brought back and hasn't shown the label is
// all it tells: so one with unsent text is known, though all read alike (note 320, "A draft in a waiting tab"). Versions
// before that mark kept the word of it in the saved list alone, by the tab's item. Until such a text has been seen
// (`unseen`), the label of a tab without any ends in CLEAN, which shows as nothing too: a tab with neither mark is from
// before, and may be the one.
const DRAFT = '\u2060', CLEAN = '\u2063';
const marked = (label) => label.endsWith(DRAFT) || label.endsWith(CLEAN);
// Before the mark a label has the tab's own title, which no other has: the kind, and one or more of OWN, a third
// character that shows as nothing. By it a tab's entry here is found, and what its page wrote down. The kind alone is a
// tab of a version before, which gave them all that one title and wrote nothing down.
const OWN = '\u2064';
const titleIn = (label) => (marked(label) ? label.slice(0, -1) : label);

/**
 * @param o.state      a Memento (context.workspaceState); without one nothing is kept
 * @param o.key        its key
 * @param o.viewType   the tabs' webview type, to recognise a restored tab that has no page yet
 * @param o.tabGroups  vscode.window.tabGroups, if there is one
 * @param o.graceMs    the wait for VS Code to restore its tabs
 * @param o.handOverMs the wait for it to give a tab in front its page
 */
function createSavedTabs(o) {
  const state = o.state, UNSEEN = o.key + '.unseen', HERE = o.key + '.here';
  // the workspace's own word: its pages mark their tabs under it, where every window of VS Code can read
  // (media/keptPage.js)
  const here = (state && state.get(HERE)) || crypto.randomUUID();
  if (state) state.update(HERE, here);
  const kept = (key) => { const list = state && state.get(key); return Array.isArray(list) ? list : []; };
  const without = ({ dirty, ...e }) => e;   // an entry's `dirty` is the word of the page its tab has now: not kept
  // the items whose unsent text, left by a version before the marks, he hasn't seen since
  const unseen = new Set([...kept(UNSEEN), ...kept(o.key).filter((e) => e.dirty).map((e) => e.id)]);
  let entries = kept(o.key).map(without);   // [{ id, data, title, paneled }]
  let closing = false, timer = null, subs = [];
  let leaving = [];          // the titles of the tabs to close once a page has said which have unsent text (closeLeaving)
  const inFront = new Map();   // title -> { timer, place }: the tabs in front of their column with no page (watch)
  function save() {
    if (!state) return;
    state.update(o.key, entries.length ? entries.map(without) : undefined);
    state.update(UNSEEN, unseen.size ? [...unseen] : undefined);
  }
  const find = (id) => entries.find((e) => e.id === id);

  const ours = (t) => !!(t && t.input && typeof t.input.viewType === 'string' && t.input.viewType.endsWith(o.viewType));

  /** The tabs of this type in every editor group. */
  const inEditor = () => ((o.tabGroups && o.tabGroups.all) || []).flatMap((g) => (g.tabs || []).filter(ours));

  /** Those with no page: the ones VS Code will restore when shown, and those left as the extensions restarted. */
  const pageless = (openTitles) => inEditor().filter((t) => !openTitles.includes(titleIn(t.label)));

  /** Whether a tab's label tells of no unsent text: it has no mark of any, and isn't one from before the marks while a
   *  text from then is unseen. */
  const clean = (t) => !t.label.endsWith(DRAFT) && (marked(t.label) || !unseen.size);

  /** The tab closes, and the cursor stays where it is. */
  const close = (t) => { Promise.resolve().then(() => o.tabGroups.close(t, true)).catch(() => { /* already closed */ }); };

  /**
   * Follows the tabs in front of their columns that have no page. VS Code gives one that waits its page as it is shown;
   * one still without when the wait is over was left as the extensions restarted, and r.back puts a new tab in its
   * place. Each is tried once, until he has turned to another in its column (not to the new one, `place`) and back; or
   * again after another wait, when r.back can't yet, or its new tab was closed on the way.
   */
  function watch(r) {
    const still = [];
    for (const t of pageless(r.openTitles())) {
      const title = titleIn(t.label), w = inFront.get(title);
      if (!t.isActive && !(w && t.group.activeTab.label === w.place)) continue;
      still.push(title);
      if (!w) inFront.set(title, { timer: setTimeout(() => handOver(title, r), o.handOverMs > 0 ? o.handOverMs : HAND_OVER_MS), place: null });
    }
    for (const [title, w] of inFront) if (!still.includes(title)) { clearTimeout(w.timer); inFront.delete(title); }
  }

  function handOver(title, r) {
    // versions before gave all tabs one title: of two that have it, neither can be told from the other
    const tab = () => { const all = pageless(r.openTitles()).filter((t) => titleIn(t.label) === title); return all.length === 1 ? all[0] : null; };
    const left = tab();
    if (!left) return;
    const its = entries.filter((e) => e.title === title), w = inFront.get(title);
    w.place = r.back({
      title, label: left.label, viewColumn: left.group.viewColumn, entry: clean(left) && its.length === 1 ? its[0] : null,
      there: () => !!tab(), close: () => close(tab()), again: () => inFront.delete(title),
    });
    if (!w.place) { inFront.delete(title); watch(r); }
  }

  return {
    here,
    entries: () => entries.map((e) => Object.assign({}, e)),
    /** A tab has a page: kept, with what reopens it and its own title. */
    opened(id, data, title) {
      const e = find(id);
      if (e) Object.assign(e, { data, title, paneled: true }); else entries.push({ id, data, title, paneled: true });
      save();
    },
    /** The tab's page has unsent text (or no longer has). */
    dirtied(id, on) { const e = find(id); if (e) e.dirty = !!on; },
    /**
     * A title of its own for a tab of the kind: the first that no other tab has, open (`openTitles`) or in the editor.
     * One VS Code brought back, with this label, keeps the one it had if it can: until VS Code tells of a new one, its
     * tab would look like one with no page.
     */
    ownTitle(kind, openTitles, label = '') {
      const had = titleIn(label), others = inEditor().map((t) => titleIn(t.label)), its = others.indexOf(had);
      if (its >= 0) others.splice(its, 1);
      const free = (title) => !openTitles.includes(title) && !others.includes(title);
      let title = kind + OWN;
      while (!free(title)) title += OWN;
      return had.startsWith(kind + OWN) && free(had) ? had : title;
    },
    /** The label of a tab with a page, which has unsent text or none. */
    label: (title, draft) => title + (draft ? DRAFT : unseen.size ? CLEAN : ''),
    /** A page is back, with unsent text or none, in a tab with this label. That tab isn't one to close: with a title of
     *  its own only from now on, it looks like one with no page until VS Code tells of that. */
    pageBack(id, label, drafted) {
      leaving = leaving.filter((title) => title !== titleIn(label));
      if (drafted && !marked(label) && unseen.delete(id)) save();
    },
    /**
     * The tabs of this type in the editor that closeWaiting may close, asked before one opens or is shown again. VS
     * Code tells of a tab's new label a moment later, so one whose page has just come back, with a title of its own at
     * last, can still look like one with no page. So a panel about to be shown again (`shown`) keeps its own tab, the
     * one in front in its column. When it is behind another tab, or its column isn't known yet, none is closed, and
     * those that wait go when the next one opens.
     */
    others(shown) {
      const all = inEditor();
      if (!shown) return all;
      const own = shown.visible && all.find((t) => t.isActive && t.group.viewColumn === shown.viewColumn);
      return own ? all.filter((t) => t !== own) : [];
    },
    /**
     * One tab of the kind at a time (note 320): the tabs of this type with no page, which their owner can't close, are
     * to be closed in the editor: `tabs`, what others() gave before the one kept was opened or shown. None is while an
     * open page has unsent text: its own tab, by a label not yet told anew, may look like one of them, and the text
     * would go with it. The caller closes its own pages with none first.
     *
     * They close at a page's word (closeLeaving). A label tells nothing of what he typed since the extensions restarted:
     * only a page can, which reads what the others wrote down, and their marks (media/keptPage.js).
     */
    closeWaiting(isOpen, tabs) {
      if (entries.some((e) => e.dirty)) return;
      if (inEditor().every((t) => marked(t.label))) unseen.clear();   // no tab is left from before the marks
      entries = entries.filter((e) => isOpen(e.id));   // those with no page go too, so none is opened again after the wait
      save();
      // and those of a click just before this, on the same item: `tabs` is none, as its new tab isn't told of yet
      leaving.push(...tabs.map((t) => titleIn(t.label)));
    },
    /**
     * A page's word on which tabs' pages hold text he hasn't sent (`typed`, their titles). The rest of those to close do,
     * but for each whose label tells of some, and, while one from before the marks is unseen, each with neither mark.
     */
    closeLeaving(typed, openTitles) {
      const going = leaving.splice(0).filter((title) => !typed.includes(title));
      for (const t of pageless(openTitles).filter(clean)) if (going.includes(titleIn(t.label))) close(t);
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
     * What the tabs showed is no longer this window's (another mailbox, a sign-out): every entry is forgotten, and the
     * tabs of this type VS Code brought back but hasn't shown, which have no page to close, are closed in the editor.
     * Those with a page are closed by their owner first; one still listed here as it goes is closed again, which does
     * nothing or fails. Each is closed on its own, so that one already gone doesn't keep the others open.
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
    dispose() {
      clearTimeout(timer);
      for (const w of inFront.values()) clearTimeout(w.timer);
      for (const s of subs.splice(0)) s.dispose();
    },
    /**
     * Called at activate. An entry with no tab to come back is opened at once; the others after the wait, unless their
     * page came back or a tab for them is still waiting to be shown.
     * @param r.isOpen(id), r.open(entry), r.openTitles()   the own titles of the tabs that have a page
     * @param r.back(left)  puts a new tab in the place of one left as the extensions restarted, and answers with its
     *                      title, or null when it can't yet: left.title, left.label and left.viewColumn, left.entry the
     *                      saved list's (null: not known, or its label tells of unsent text), left.there() whether it is
     *                      still there with no page, left.close(), and left.again(): the new one was closed on the way
     */
    restore(r) {
      // a tab VS Code brought back but never showed has no page, so no dispose of its own tells of its closing: the
      // user closing it is seen here, by its title, and its entry goes
      const groups = o.tabGroups;
      if (groups && groups.onDidChangeTabs && !subs.length) {
        subs.push(groups.onDidChangeTabs((ev) => {
          if (closing) return;
          let changed = false;
          for (const t of (ev && ev.closed) || []) {
            if (!ours(t)) continue;
            const i = entries.findIndex((e) => e.title === titleIn(t.label) && !r.isOpen(e.id));
            if (i >= 0) { entries.splice(i, 1); changed = true; }
          }
          if (changed) save();
          watch(r);
        }));
        // as the extensions start VS Code may tell of the tabs after this, in a word on their columns alone
        if (groups.onDidChangeTabGroups) subs.push(groups.onDidChangeTabGroups(() => watch(r)));
        watch(r);
      }
      for (const e of entries.slice()) if (!e.paneled && !r.isOpen(e.id)) r.open(e);
      if (!entries.some((e) => e.paneled && !r.isOpen(e.id))) return;
      timer = setTimeout(() => {
        timer = null;
        if (closing) return;
        const waiting = pageless(r.openTitles()).map((t) => titleIn(t.label));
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
