'use strict';
// One tab per kind (notes 310, 320, 410 and 420): the tests the ticket, page, chat and email tabs share, as each part
// has its own copy of savedTabs.js. They run on tabs told of as VS Code tells an extension of them (read in 1.148,
// 2026-12-23), not on the short cut of a fake whose new tab is there and in front at once.
//
// createWebviewPanel returns before VS Code has said anything of the new tab. Its word comes in messages of their own:
// the tab, not in front yet; that it is in front; then the panels' states, the first word of the new panel's column. A
// panel shown again has the last two. The extension's own timers run before, between or after them, and in a remote
// window each message takes a trip over the network. So here each waits until the test lets it in, and a test runs once
// for every number of them let in before the part's timers run.
//
// A panel's new title is a message too. A tab keeps its label over a reload, and VS Code gives it its page again only
// as it is shown: until then the label is all it tells of the tab.
const assert = require('node:assert');

const WAIT = 200;   // in these tests, ms a part gives VS Code to bring its tabs back after a reload: more than a start takes

/** Puts such tabs in the fake vscode, in two editor groups, the first the active one; `end` takes them out again. The
 *  fake's panels call made, shown and gone while they are in (ui.panelTabs), and its own clearing leaves them. */
function panelTabs(vscode, ui) {
  const groups = vscode.window.tabGroups, { resetTabs } = ui;
  const { all: allBefore, activeTabGroup, close, onDidChangeTabs } = groups;
  const all = [1, 2].map((viewColumn) => ({ viewColumn, isActive: viewColumn === 1, tabs: [], activeTab: null }));
  const heard = [], news = [];
  let made = 0;
  let coming = null;   // the tab that waited, while VS Code makes it a panel again
  const fire = (kind, tab) => { for (const fn of heard) fn({ opened: [], closed: [], changed: [], [kind]: [tab] }); };
  function add(name, label, viewType, group, panel) {
    const input = { viewType: 'mainThreadWebview-' + viewType };
    const tab = { name, label, viewType, input, group, panel, get isActive() { return group.activeTab === tab; } };
    group.tabs.push(tab);
    fire('opened', tab);
    return tab;
  }
  const toFront = (tab) => { tab.group.activeTab = tab; fire('changed', tab); };
  function remove(tab) {
    const g = tab.group;
    g.tabs = g.tabs.filter((t) => t !== tab);
    if (g.activeTab === tab) g.activeTab = g.tabs.at(-1) || null;
    fire('closed', tab);
  }
  const has = (tab) => !!tab && tab.group.tabs.includes(tab);
  const named = (name) => all.flatMap((g) => g.tabs).find((t) => t.name === name);
  function states() {
    for (const p of ui.panels) {
      if (p.disposed || !p.tab || (p.visible === p.tab.isActive && p.viewColumn === p.tab.group.viewColumn)) continue;
      p.viewColumn = p.tab.group.viewColumn;
      p._setView(p.tab.isActive, p.tab.isActive);
    }
  }
  /** A panel's title is its tab's label, a new one told of later, the same one again not at all. */
  function titled(panel) {
    let title = panel.title;
    const set = (to) => {
      if (to === title) return;
      title = to;
      news.push(() => { if (has(panel.tab)) { panel.tab.label = to; fire('changed', panel.tab); } });
    };
    Object.defineProperty(panel, 'title', { enumerable: true, configurable: true, get: () => title, set });
  }
  const tabs = {
    opensIn: 1,      // the column a panel made in ViewColumn.Active opens in
    refused: null,   // the name of a tab VS Code won't close
    made(panel, column) {
      titled(panel);
      if (coming) { coming.panel = panel; Object.assign(panel, { tab: coming, viewColumn: coming.group.viewColumn }); return; }
      const want = column && typeof column === 'object' ? column.viewColumn : column;
      const name = `opened ${++made}`, label = panel.title, group = all[(want > 0 ? want : tabs.opensIn) - 1];
      news.push(() => { if (!panel.disposed) panel.tab = add(name, label, panel.viewType, group, panel); });
      tabs.shown(panel);
    },
    shown(panel) { news.push(() => { if (!panel.disposed) toFront(panel.tab); }, states); },
    gone(panel) { news.push(() => { if (has(panel.tab)) remove(panel.tab); }); },
    /** Lets in the next `n` of the messages that wait, by default all. */
    tell(n = Infinity) { for (; n > 0 && news.length; n--) news.shift()(); },
    /** A tab with no page of ours comes to the front of a column: of a kind `k` ({ label, viewType }), one VS Code
     *  brought back after a reload and waits to show; without, another extension's. */
    put(column, name, k) {
      toFront(add(name, k ? k.label : name, k ? k.viewType : 'another.view', all[column - 1]));
      states();
    },
    /** The window closes: its tabs go with it, and the next window's extensions hear nothing of that. */
    windowCloses() { news.length = 0; for (const g of all) { g.tabs = []; g.activeTab = null; } },
    /** The window reloads: its tabs come back, but for the one named `lost`, each with the label it had, and none with
     *  its page until it is shown. */
    windowReloads(lost) {
      news.length = 0;
      for (const p of ui.panels) p.tab = null;
      for (const g of all) {
        g.tabs = g.tabs.filter((t) => t.name !== lost);
        if (!g.tabs.includes(g.activeTab)) g.activeTab = g.tabs.at(-1) || null;
        for (const t of g.tabs) t.panel = null;
      }
    },
    /** He shows a tab that waits: VS Code makes it a panel, for its page to come back in. */
    shows(name) {
      coming = named(name);
      toFront(coming); news.push(states);
      try { return vscode.window.createWebviewPanel(coming.viewType, coming.label, coming.group.viewColumn, {}); } finally { coming = null; }
    },
    /** He closes a tab by its cross. */
    closes(name) { const tab = named(name); remove(tab); if (tab.panel) tab.panel.dispose(); },
    /** A tab's label is the one an older version left it with. */
    labelled(name, label) { named(name).label = label; },
    /** The names of the tabs in each group, the one in front with a star. */
    list: () => all.map((g) => g.tabs.map((t) => t.name + (t.isActive ? '*' : ''))),
    end() { Object.assign(groups, { all: allBefore, activeTabGroup, close, onDidChangeTabs }); Object.assign(ui, { panelTabs: null, resetTabs }); },
  };
  Object.assign(groups, {
    all, activeTabGroup: all[0],
    onDidChangeTabs: (fn) => { heard.push(fn); return { dispose() { heard.splice(heard.indexOf(fn), 1); } }; },
    // as VS Code's: refused for a tab it doesn't know, and a panel goes with its tab
    close: async (tab) => {
      if (!has(tab) || tab.name === tabs.refused) throw new Error('Tab close: Invalid tab not found!');
      remove(tab);
      if (tab.panel) tab.panel.dispose();
      return true;
    },
  });
  Object.assign(ui, { panelTabs: tabs, resetTabs() {} });
  return tabs;
}

/**
 * @param k.what                what a click opens, for the tests' names ("a ticket")
 * @param k.label, k.viewType   its tab's
 * @param k.vscode, k.ui        the fake
 * @param k.start(wait)         the part, started afresh with nothing open, giving VS Code `wait` ms to bring tabs back
 * @param k.stop()              and stopped
 * @param k.reload(wait)        the window closes, its tabs kept, and opens again
 * @param k.open(n)             a click on item n (1 or 2; up to 4 with k.keepsDraft)
 * @param k.restore(n, panel, draft)   VS Code brings its tab back, shown, after a reload, its page having kept `draft`
 * @param k.unsent(n, on)       the page of the nth open tab has an editor open or unsent text, or no longer has
 * @param k.keepsDraft          its page keeps unsent text over a reload
 * @param k.listBefore(items)   with k.keepsDraft: the saved list becomes as a version before the label's mark left it,
 *                              those items' pages with a draft
 */
function oneTabPerKind(test, k) {
  const after = (ms) => new Promise((r) => setTimeout(r, ms));
  const timers = () => after(5);   // the part's own that are due
  const each = (title, messages, expected, run) => test(`one tab per kind: ${k.what} ${title}`, async () => {
    const got = {}, want = {};
    for (let n = 0; n <= messages; n++) {
      const tabs = panelTabs(k.vscode, k.ui);
      const tellAll = async () => { tabs.tell(); await timers(); tabs.tell(); };
      const t = {
        tabs, n,
        /** A click, n of VS Code's messages let in, the part's timers, then the rest. */
        async click(item) { await k.open(item); tabs.tell(n); await timers(); await tellAll(); },
        /** A click all of whose messages are in before anything else. */
        async opened(item) { await k.open(item); await tellAll(); },
        /** k.unsent, a while before what comes next. */
        async unsent(nth, on) { k.unsent(nth, on); await tellAll(); },
        async reloads(lost) { tabs.windowReloads(lost); await k.reload(WAIT); },
        /** He shows a tab that waited, item n's, and its page comes back, with the draft it kept. */
        async shows(name, item, draft) { await k.restore(item, tabs.shows(name), draft); await tellAll(); },
        /** The wait after a reload is over, and what the part does then is done. */
        async waited() { await after(WAIT + 100); await tellAll(); },
      };
      try {
        await k.start(WAIT);
        await run(t);
        got[`${n} told`] = tabs.list();
        want[`${n} told`] = expected;
      } finally { await k.stop(); tabs.end(); }
    }
    assert.deepStrictEqual(got, want);
  });

  // found on 2026-12-23: the clean-up ran between VS Code's first two messages, took the new tab for one left from
  // before a reload and closed it, so about one click in seven with no such tab open did nothing
  each('opened stays, and those waiting to be shown since a reload go, in every group', 3,
    [['another view*'], ['opened 1*']], async ({ tabs, click }) => {
      tabs.put(1, 'another view'); tabs.put(1, 'waiting 1', k);
      tabs.put(2, 'waiting 2', k); tabs.put(2, 'waiting 3', k);
      tabs.opensIn = 2;   // while the first group is still the active one, as far as VS Code has told
      await click(1);
    });

  each("opened, one that waits and VS Code won't close: the others go all the same", 0,
    [['waiting 1', 'opened 1*'], []], async ({ tabs, click }) => {
      tabs.put(1, 'waiting 1', k); tabs.put(1, 'waiting 2', k);
      tabs.refused = 'waiting 1';
      await click(1);
    });

  each('in front, clicked again, stays, and those waiting go', 2,
    [['another view*'], ['opened 1*']], async ({ tabs, click }) => {
      tabs.put(1, 'another view'); tabs.put(1, 'waiting 1', k); tabs.put(2, 'waiting 2', k);
      await k.restore(1, k.vscode.window.createWebviewPanel(k.viewType, k.label, 2, {}));
      tabs.tell(); await timers();
      assert.deepStrictEqual(tabs.list(), [['another view', 'waiting 1*'], ['waiting 2', 'opened 1*']], 'as after a reload');
      await click(1);
    });

  // which of the tabs is its own is a guess, all being labelled alike: a wrong one must never cost what he typed
  each('in front with unsent work, clicked again, closes none', 2,
    [['waiting 1*'], ['waiting 2', 'opened 1*']], async ({ tabs, click, unsent }) => {
      tabs.put(1, 'waiting 1', k); tabs.put(2, 'waiting 2', k);
      await k.restore(1, k.vscode.window.createWebviewPanel(k.viewType, k.label, 2, {}));
      tabs.tell(); await unsent(1, true);
      await click(1);
    });

  each('in front, its unsent work sent or cleared, clicked again, stays, and those waiting go', 2,
    [['opened 1*'], []], async ({ tabs, click, opened, unsent }) => {
      await opened(1); await unsent(1, true); await unsent(1, false);
      tabs.put(2, 'waiting', k);
      await click(1);
    });

  each('in front, clicked again, with unsent work in another beside it, closes none', 2,
    [['opened 1*'], ['opened 2', 'waiting*']], async ({ tabs, click, opened, unsent }) => {
      await opened(1); await unsent(1, true);
      tabs.opensIn = 2; await opened(2); await unsent(2, true); await unsent(1, false);
      tabs.put(2, 'waiting', k);
      await click(1);
    });

  // Its page keeps nothing typed over a reload: one that comes back, or takes its place, has nothing unsent in it.
  if (!k.keepsDraft) {
    each('with unsent work before a reload, its tab shown since, clicked again: it stays, and those waiting go', 2,
      [['opened 1*'], []], async ({ tabs, click, opened, unsent, reloads, shows }) => {
        await opened(1); await unsent(1, true);
        await reloads(); tabs.put(2, 'waiting', k);
        await shows('opened 1', 1);
        await click(1);
      });

    each('with unsent work before a reload, opened again while its tab waits: that tab goes, and the rest that wait', 3,
      [['another view', 'opened 2*'], []], async ({ tabs, click, opened, unsent, reloads }) => {
        await opened(1); await unsent(1, true); tabs.put(1, 'another view');
        await reloads(); tabs.put(2, 'waiting', k);
        await click(1);
      });
  }

  // Its page keeps an unsent draft over a reload, in its tab. Found on 2026-12-23: the drafts of tabs not shown since
  // were known by their threads alone, and tab and thread couldn't be matched, so such a tab was closed, the draft with
  // it, by the second click on another thread, or once its own had been opened again and closed.
  if (k.keepsDraft) {
    /** Item 1 has a draft and another view in front of its tab, and the window has reloaded: its tab waits. */
    const left = async ({ tabs, opened, unsent, reloads }) => { await opened(1); await unsent(1, true); tabs.put(1, 'another view'); await reloads(); };

    each('with a draft, its tab not shown since a reload, stays as others open, and the rest that wait go', 3,
      [['opened 1', 'opened 4*'], []], async ({ tabs, click, opened, unsent, reloads, shows }) => {
        await opened(1); await unsent(1, true); await opened(2);
        await reloads(); tabs.put(2, 'waiting', k);
        await shows('opened 2', 2);   // the one in front, which VS Code shows at once
        await click(3);
        assert.deepStrictEqual(tabs.list(), [['opened 1', 'opened 3*'], []]);
        await click(4);
      });

    each('with a draft, its tab not shown over two reloads, stays as another opens after each', 3,
      [['opened 1', 'another view', 'opened 3*'], []], async (t) => {
        await left(t); await t.click(2);
        await t.reloads(); await t.click(3);
      });

    each("with a draft, opened again while its tab waits since a reload: that tab, shown, takes the new one's place", 3,
      [['opened 1*', 'another view'], []], async (t) => {
        await left(t); await t.click(1);
        assert.deepStrictEqual(t.tabs.list(), [['opened 1', 'another view', 'opened 2*'], []]);
        await t.shows('opened 1', 1, 'typed');
      });

    each('with a draft, opened again while its tab waits since a reload, then another: the tab with the draft stays', 3,
      [['opened 1', 'another view', 'opened 3*'], []], async (t) => { await left(t); await t.click(1); await t.click(2); });

    each('with a draft, opened again while its tab waits since a reload, and closed: the tab with the draft stays', 3,
      [['opened 1', 'another view', 'opened 3*'], []], async (t) => {
        await left(t); await t.opened(1); t.tabs.closes('opened 2');
        await t.click(2);
      });

    each('with unsent text both in its tab from before a reload and in the one opened since: the newer stays', 0,
      [['another view', 'opened 2*'], []], async (t) => {
        await left(t); await t.opened(1); await t.unsent(1, true);
        await t.shows('opened 1', 1, 'typed');
      });

    each('with a draft, shown after a reload, stays as another is clicked before its page has loaded', 3,
      [['opened 1', 'another view', 'opened 2*'], []], async (t) => {
        await left(t); await t.shows('opened 1', 1, 'typed');
        await t.click(2);
      });

    each('with a draft from before a reload, sent or cleared since, goes as another opens', 3,
      [['another view', 'opened 2*'], []], async (t) => {
        await left(t); await t.shows('opened 1', 1, 'typed'); await t.unsent(1, true); await t.unsent(1, false);
        await t.click(2);
      });

    each('with a draft sent or cleared before a reload, its tab not shown since, goes as another opens', 3,
      [['another view', 'opened 2*'], []], async ({ tabs, click, opened, unsent, reloads }) => {
        await opened(1); await unsent(1, true); await unsent(1, false); tabs.put(1, 'another view');
        await reloads(); await click(2);
      });

    each("with a draft, its tab waiting to be shown since a reload, isn't opened beside it", 0,
      [['opened 1', 'another view*'], []], async (t) => { await left(t); await t.waited(); });

    each("with a draft, shown after a reload, and another VS Code didn't bring back: that one is opened again", 0,
      [['opened 1', 'opened 3*'], []], async (t) => {
        await t.opened(1); await t.unsent(1, true); await t.opened(2);
        await t.reloads('opened 2'); await t.shows('opened 1', 1, 'typed');
        await t.waited();
      });

    each("with a draft, its tab closed before it was shown after a reload, isn't opened again", 0,
      [['another view*'], []], async (t) => { await left(t); t.tabs.closes('opened 1'); await t.waited(); });

    // Versions before the label's mark kept the word of a draft in the saved list alone, by its thread, and no label
    // told of one: in a window that reloads from such a version into this one, any tab from then may have it. So those
    // stay until that draft has been seen, or none of them is left, and only those: found on 2026-12-23, while all that
    // waited stayed, one more tab was left with each reload.
    const older = (title) => `with a draft from a version before the mark, ${title}`;
    /** Such a version left two tabs behind another view, item 2's (`opened 1`) and item 1's (`opened 2`), the second
     *  with a draft, or those of `drafts`, and the window has reloaded: both wait. */
    const leftBefore = async (t, drafts = [1]) => {
      await t.opened(2); await t.unsent(1, true); await t.opened(1); t.tabs.put(1, 'another view');
      for (const name of ['opened 1', 'opened 2']) t.tabs.labelled(name, k.label);
      k.listBefore(drafts);
      await t.reloads();
    };
    /** A file comes in front, and the window reloads: no tab of this kind is shown. */
    const behind = async (t, file) => { t.tabs.put(1, file); await t.reloads(); };
    /** He shows the tab with the draft from then, and sends it or clears it. */
    const seen = async (t) => { await t.shows('opened 2', 1, 'typed'); await t.unsent(1, true); await t.unsent(1, false); };

    each(older('not shown over two more reloads: the tabs from then stay, and those opened since go'), 3,
      [['opened 1', 'opened 2', 'another view', 'file 1', 'file 2', 'opened 7*'], []], async (t) => {
        await leftBefore(t);
        for (const file of ['file 1', 'file 2']) { await t.opened(3); await t.opened(4); await behind(t, file); }
        await t.click(3);
      });

    each(older('not shown since, and one opened since clicked again behind a file, then another: the tabs from then stay'), 3,
      [['opened 1', 'opened 2', 'another view', 'file', 'opened 4*'], []], async (t) => {
        await leftBefore(t); await t.opened(3); t.tabs.put(1, 'file');
        await t.click(3); await t.click(4);
      });

    for (const [which, item] of [['another', 2], ['another of the same one, without it,', 1]]) {
      each(older(`${which} from then shown first, then one opened: its tab stays`), 3,
        [['opened 2', 'another view', 'opened 3*'], []], async (t) => { await leftBefore(t); await t.shows('opened 1', item); await t.click(3); });
    }

    each(older('and another with one: that one shown and sent after one more reload, the first\'s tab stays'), 3,
      [['opened 2', 'another view', 'file', 'opened 4*'], []], async (t) => {
        await leftBefore(t, [2, 1]); await t.opened(3); await behind(t, 'file');
        await t.shows('opened 1', 2, 'typed'); await t.unsent(1, true); await t.unsent(1, false);
        await t.click(4);
      });

    each(older('shown while a newer one is typed: it goes, and after a reload so do the rest from then as one opens'), 3,
      [['another view', 'file', 'opened 4*'], []], async (t) => {
        await leftBefore(t); await t.opened(1); await t.unsent(1, true);
        await t.shows('opened 2', 1, 'typed'); await t.unsent(1, false);
        await behind(t, 'file'); await t.click(3);
      });

    each(older('opened again while its tab waits, then another, and one more after a reload: its tab stays'), 3,
      [['opened 1', 'opened 2', 'another view', 'file', 'opened 5*'], []], async (t) => {
        await leftBefore(t); await t.click(1); await t.click(3);
        await behind(t, 'file'); await t.click(4);
      });

    each(older('opened again while its tab waits, and closed, then another after a reload: its tab stays'), 3,
      [['opened 1', 'opened 2', 'another view', 'file', 'opened 4*'], []], async (t) => {
        await leftBefore(t); await t.opened(1); t.tabs.closes('opened 3');
        await behind(t, 'file'); await t.click(3);
      });

    each(older('opened again and left with a newer one, which he sends after a reload: the older one\'s tab stays'), 3,
      [['opened 1', 'opened 2', 'another view', 'file', 'opened 4*'], []], async (t) => {
        await leftBefore(t); await t.opened(1); await t.unsent(1, true); await behind(t, 'file');
        await t.shows('opened 3', 1, 'newer'); await t.unsent(1, true); await t.unsent(1, false);
        await t.click(3);
      });

    each(older('shown since, stays over one more reload, and the rest from then go'), 3,
      [['opened 2', 'another view', 'file', 'opened 3*'], []], async (t) => {
        await leftBefore(t); await t.shows('opened 2', 1, 'typed'); await t.unsent(1, true);
        await behind(t, 'file'); await t.click(3);
      });

    each(older('sent or cleared since: the tabs from then go as another opens'), 3,
      [['another view', 'opened 3*'], []], async (t) => { await leftBefore(t); await seen(t); await t.click(3); });

    each(older('sent or cleared since, and none opened before a reload: the tabs from then go as one opens'), 3,
      [['another view', 'file', 'opened 3*'], []], async (t) => { await leftBefore(t); await seen(t); await behind(t, 'file'); await t.click(3); });

    each(older("its tab closed before it was shown: another from then stays until he has shown it, and those opened since go"), 3,
      [['another view', 'file', 'opened 5*'], []], async (t) => {
        await leftBefore(t); t.tabs.closes('opened 2'); await t.opened(3);
        await behind(t, 'file'); await t.opened(4);
        assert.deepStrictEqual(t.tabs.list(), [['opened 1', 'another view', 'file', 'opened 4*'], []]);
        await t.shows('opened 1', 2); await t.click(3);
      });

    each(older("and no other from then, closed before it was shown: it isn't opened again"), 0,
      [['another view*'], []], async (t) => {
        await leftBefore(t); t.tabs.closes('opened 1'); t.tabs.closes('opened 2');
        await t.reloads(); await t.waited();
      });

    /** The tab with the draft from then is the only one left; he opens item 3, shows that tab and closes it, and the
     *  window reloads behind a file. Item 3's tab, the only one now, waits with the mark it was opened with. */
    const onlyNewer = async (t) => {
      await leftBefore(t); t.tabs.closes('opened 1');
      await t.opened(3); await t.shows('opened 2', 1, 'typed'); t.tabs.closes('opened 2');
      await behind(t, 'file');
    };

    each(older("shown and closed since: one opened meanwhile, its tab waiting after a reload, isn't opened beside it"), 0,
      [['another view', 'opened 3', 'file*'], []], async (t) => { await onlyNewer(t); await t.waited(); });

    each(older("shown and closed since: one opened meanwhile, closed before it was shown after a reload, isn't opened again"), 0,
      [['another view', 'file*'], []], async (t) => {
        await onlyNewer(t); t.tabs.closes('opened 3');
        await t.reloads(); await t.waited();
      });

    each(older("closed before it was shown: of two opened since, one VS Code didn't bring back after a reload is opened again"), 0,
      [['another view', 'opened 4', 'opened 5*'], []], async (t) => {
        await leftBefore(t); t.tabs.closes('opened 1');
        await t.opened(3); await t.unsent(1, true); await t.opened(4); t.tabs.closes('opened 2');
        await t.reloads('opened 3'); await t.shows('opened 4', 4);
        await t.waited();
      });
  }

  // which of the tabs is its own can't be told then, so one that waits is left until the next opens
  each('behind another tab, clicked again, stays; the next one opened closes it and what waits', 2,
    [['another view', 'opened 2*'], []], async ({ tabs, click }) => {
      await click(1);
      tabs.put(1, 'waiting 1', k); tabs.put(1, 'another view');
      await click(1);
      assert.deepStrictEqual(tabs.list(), [['opened 1*', 'waiting 1', 'another view'], []]);
      await click(2);
    });

  each('behind another of its kind, clicked, stays, and the other goes', 2,
    [['opened 1*'], []], async ({ tabs, click, opened, unsent }) => {
      await opened(1); k.unsent(1, true);   // typed just as another is clicked
      await opened(2);
      assert.deepStrictEqual(tabs.list(), [['opened 1', 'opened 2*'], []], 'unsent work in the first keeps it');
      await unsent(1, false);
      await click(1);
    });

  each('clicked twice at once stays', 3, [['opened 1*'], []], async ({ tabs, n, click }) => {
    await k.open(1); tabs.tell(n);
    await click(1);
  });

  each('gives way to another clicked at once', 3, [['opened 2*'], []], async ({ tabs, n, click }) => {
    await k.open(1); tabs.tell(n);
    await click(2);
  });

  // the part opens again itself what VS Code didn't bring back: he clicked nothing, so nothing closes
  each('and another, both opened again after a reload, stay', 0,
    [['opened 3', 'opened 4*'], []], async ({ tabs, opened, waited }) => {
      await opened(1); k.unsent(1, true); await opened(2); k.unsent(2, true);
      tabs.windowCloses(); await k.reload(WAIT);
      await waited();
    });

  each("opened, one that waits closed by its cross: a reload that doesn't bring the first back opens it again", 0,
    [['opened 2*'], []], async ({ tabs, opened, waited }) => {
      await opened(1); tabs.put(1, 'waiting', k); tabs.closes('waiting');
      tabs.windowCloses(); await k.reload(WAIT);
      await waited();
    });

  each("opened after a reload: one VS Code didn't bring back isn't opened again beside it, nor after the next", 0,
    [['waiting 2*'], []], async ({ tabs, click, opened, waited }) => {
      await opened(1);
      tabs.windowCloses(); await k.reload(WAIT);
      await click(2); await waited();
      assert.deepStrictEqual(tabs.list(), [['opened 2*'], []]);
      tabs.windowCloses(); await k.reload(WAIT); tabs.put(1, 'waiting 2', k);
      await waited();
    });
}

module.exports = { oneTabPerKind };
