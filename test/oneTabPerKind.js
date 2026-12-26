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
//
// When the extensions restart and the window stays (Restart Extensions, or an extension updated under them), so do the
// tabs, each with the page it had. What that page posts reaches nobody, and VS Code never gives it to the part again:
// the part, started afresh, hears of the tab as of one that waits.
//
// The clock of setTimeout is the tests' own: it goes on only as they say, so they don't wait, nor is any the slower or
// other for a busy machine.
const assert = require('node:assert');
const { mock } = require('node:test');

/** What is under way that waits for no timer is done. */
const settle = async () => { for (let i = 0; i < 12; i++) await new Promise((r) => setImmediate(r)); };
const WAIT = 200;   // in these tests, ms a part gives VS Code to bring its tabs back after a reload
const DRAFT = '\u2060';   // what a label ends in while its tab's page has a draft, where it tells of one
const CLEAN = '\u2063';   // and while it has none, as long as there is one from before those marks he hasn't seen

/** Puts such tabs in the fake vscode, in two editor groups, the first the active one; `end` takes them out again. The
 *  fake's panels call made, shown and gone while they are in (ui.panelTabs), and its own clearing leaves them. A page set
 *  in a panel loads, and hears what is posted to it, once VS Code has told of all that came before. */
function panelTabs(vscode, ui, k) {
  const groups = vscode.window.tabGroups, { resetTabs } = ui;
  const { all: allBefore, activeTabGroup, close, onDidChangeTabs, onDidChangeTabGroups } = groups;
  const all = [1, 2].map((viewColumn) => ({ viewColumn, isActive: viewColumn === 1, tabs: [], activeTab: null }));
  const heard = [], heardOfGroups = [], news = [];
  let made = 0;
  let coming = null;   // the tab that waited, while VS Code makes it a panel again
  const fire = (kind, tab) => { for (const fn of heard) fn({ opened: [], closed: [], changed: [], [kind]: [tab] }); };
  /** VS Code has told of all its tabs at once: a word on the columns, and none on the tabs. */
  const fireGroups = () => { for (const fn of heardOfGroups) fn({ opened: [], closed: [], changed: all }); };
  function add(name, label, viewType, group, panel) {
    const input = { viewType: 'mainThreadWebview-' + viewType };
    const tab = { name, label, viewType, input, group, panel, get isActive() { return group.activeTab === tab; } };
    group.tabs.push(tab);
    fire('opened', tab);
    return tab;
  }
  const toFront = (tab) => { tab.group.activeTab = tab; fire('changed', tab); };
  /** The tab in front is to go: VS Code tells first of the next in front, then that it closed. */
  function givesWay(tab) {
    const next = tab.group.tabs.filter((t) => t !== tab).at(-1);
    if (tab.isActive && next) toFront(next);
  }
  function remove(tab) {
    const g = tab.group;
    givesWay(tab);
    g.tabs = g.tabs.filter((t) => t !== tab);
    if (!g.tabs.length) g.activeTab = null;
    if (tab.panel) tab.panel.tab = null;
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
  /** Each page set in a panel loads after the messages that wait by then, and hears each word posted to it after those
   *  that wait then, unless another is set, or the panel goes. */
  function loading(panel) {
    const { webview } = panel, post = webview.postMessage;
    let html = webview.html;
    const then = (does) => { const page = html; news.push(() => { if (html === page && has(panel.tab) && !panel.disposed) does(); }); };
    Object.defineProperty(webview, 'html', { enumerable: true, configurable: true, get: () => html, set: (to) => { html = to; then(() => k.loads(panel)); } });
    webview.postMessage = (m) => { then(() => k.hears(panel, m)); return post.call(webview, m); };
  }
  const tabs = {
    opensIn: 1,      // the column a panel made in ViewColumn.Active opens in
    refused: null,   // the name of a tab VS Code won't close
    jumped: false,   // whether closing a tab in front of its column took the cursor to the next one there
    took: false,     // whether the last panel made took the cursor
    made(panel, column) {
      titled(panel);
      tabs.took = !(column && column.preserveFocus);
      loading(panel);
      if (coming) { coming.panel = panel; Object.assign(panel, { tab: coming, viewColumn: coming.group.viewColumn }); return; }
      const want = column && typeof column === 'object' ? column.viewColumn : column;
      const name = `opened ${++made}`, label = panel.title, group = all[(want > 0 ? want : tabs.opensIn) - 1];
      news.push(() => { panel.tab = add(name, label, panel.viewType, group, panel); });
      tabs.shown(panel);
    },
    shown(panel) { news.push(() => { if (has(panel.tab)) toFront(panel.tab); }, states); },
    /** A panel closed at once has a tab all the same, for as long as those words take. One of a window before has none. */
    gone(panel) { if (panel.tab !== null) news.push(...[givesWay, remove].map((does) => () => { if (has(panel.tab)) does(panel.tab); })); },
    /** Lets in the next `n` of the messages that wait, by default all. */
    tell(n = Infinity) { for (; n > 0 && news.length; n--) news.shift()(); },
    /** A tab with no page of ours comes to the front of a column: of a kind `k` ({ label, viewType }), one VS Code
     *  brought back after a reload and waits to show; without, another extension's. */
    put(column, name, k) {
      toFront(add(name, k ? tabs.label() : name, k ? k.viewType : 'another.view', all[column - 1]));
      states();
    },
    /** The label of one more tab of the kind. */
    label: () => k.labelBeside(all.flatMap((g) => g.tabs.map((t) => t.label))),
    /** The window closes: its tabs go with it, and the next window's extensions hear nothing of that. */
    windowCloses() { tabs.over(); for (const g of all) { g.tabs = []; g.activeTab = null; } },
    /** The window reloads: its tabs come back, but for the one named `lost`, each with the label it had, and none with
     *  its page until it is shown. */
    windowReloads(lost) {
      tabs.over();
      for (const g of all) {
        g.tabs = g.tabs.filter((t) => t.name !== lost);
        if (!g.tabs.includes(g.activeTab)) g.activeTab = g.tabs.at(-1) || null;
        for (const t of g.tabs) Object.assign(t, { panel: null, left: null });
      }
    },
    /** The extensions restart, and the window stays, its tabs with it, each with its page (`left`): what that posts from
     *  now on reaches nobody. Of the part's panels VS Code tells no more. */
    extensionsRestart() {
      tabs.over();
      for (const t of all.flatMap((g) => g.tabs)) if (t.panel) { t.left = t.panel; t.panel = null; }
    },
    /** What VS Code has yet to tell goes untold, and it tells no more of the part's panels. */
    over() { news.length = 0; for (const p of ui.panels) p.tab = null; },
    /** VS Code has yet to tell the part of its tabs, as it may as the extensions start; what this gives tells of them. */
    untold() {
      const were = all.map(({ tabs: list, activeTab }) => ({ tabs: list, activeTab }));
      for (const g of all) Object.assign(g, { tabs: [], activeTab: null });
      return () => { all.forEach((g, i) => Object.assign(g, were[i])); fireGroups(); };
    },
    /** The page a tab was left with as the extensions restarted. */
    leftIn: (name) => named(name).left,
    /** He turns to a tab: one left with its page, or another extension's. */
    turnsTo(name) { toFront(named(name)); states(); },
    /** He shows a tab that waits: VS Code makes it a panel, for its page to come back in. */
    shows(name) {
      coming = named(name);
      toFront(coming); news.push(states);
      try { return vscode.window.createWebviewPanel(coming.viewType, coming.label, coming.group.viewColumn, {}); } finally { coming = null; }
    },
    /** He closes a tab by its cross. */
    closes(name) { const tab = named(name); remove(tab); if (tab.panel) tab.panel.dispose(); },
    /** A tab's label is the one an older version left it with, all the kind's alike but for the mark, if any. */
    labelled(name, mark = '') { named(name).label = k.label + mark; },
    /** VS Code tells of every tab anew, as it does when a column comes or goes: each is another object from then on. */
    retold() {
      for (const g of all) {
        const { activeTab } = g;
        g.tabs = g.tabs.map((t) => {
          const { isActive, ...of } = t, tab = { ...of, get isActive() { return g.activeTab === tab; } };
          if (activeTab === t) g.activeTab = tab;
          if (tab.panel) tab.panel.tab = tab;
          return tab;
        });
      }
      fireGroups();
    },
    /** The names of the tabs in each group, the one in front with a star. */
    list: () => all.map((g) => g.tabs.map((t) => t.name + (t.isActive ? '*' : ''))),
    /** @returns how many listeners the tabs still have */
    end() {
      Object.assign(groups, { all: allBefore, activeTabGroup, close, onDidChangeTabs, onDidChangeTabGroups });
      Object.assign(ui, { panelTabs: null, resetTabs });
      return heard.length + heardOfGroups.length;
    },
  };
  const event = (list) => (fn) => { list.push(fn); return { dispose() { list.splice(list.indexOf(fn), 1); } }; };
  Object.assign(groups, {
    all, activeTabGroup: all[0], onDidChangeTabs: event(heard), onDidChangeTabGroups: event(heardOfGroups),
    // as VS Code's: refused for a tab it doesn't know, and a panel goes with its tab
    close: async (tab, keepsCursor) => {
      if (!has(tab) || tab.name === tabs.refused) throw new Error('Tab close: Invalid tab not found!');
      if (tab.isActive && !keepsCursor) tabs.jumped = true;
      remove(tab);
      if (tab.panel) tab.panel.dispose();
      return true;
    },
  });
  Object.assign(ui, { panelTabs: tabs, resetTabs() {} });
  return tabs;
}

/**
 * A part's pages, as its page's script and media/keptPage.js are to the host (the part's own page tests run the two
 * themselves), and what oneTabPerKind asks of them. What a page holds is kept in its tab (`holds`), and
 * written down under its tab's title in the window, whose own outlasts a reload and a restart of the extensions. That it
 * holds unsent text is marked where every window's pages read it, under the workspace's own word and that title, and
 * there it outlasts a quit too. A page names the tabs with unsent text by both.
 * @param o.title                  the first title a tab of its own has
 * @param o.live()                 the panels of the open tabs, in the order they were made
 * @param o.saved()                the list the part keeps of them
 * @param o.restore(panel, state)  VS Code gives the part a tab, with what its page held
 * @param o.id(n)                  item n's id in that list
 * @param o.state(id)              what its page holds with nothing typed in it
 * @param o.typing(state, text)    what it holds with this text typed, or none ('')
 * @param o.text(state)            the text typed in what it holds, or ''
 * @param o.tells                  the message that tells the host whether it holds unsent text
 */
function keptPages(o) {
  const inWindow = new Map(), marks = new Set();
  const attribute = (panel, name) => (new RegExp(`<body[^>]* data-${name}="([^"]*)"`).exec(panel.webview.html) || [])[1];
  const mark = (panel, title = attribute(panel, 'tab')) => `${attribute(panel, 'here')}:${title}`;
  const post = (panel, m) => panel.webview._receive(m);
  function holds(panel, state) {
    panel.holds = state; inWindow.set(attribute(panel, 'tab'), state);
    if (o.text(state)) marks.add(mark(panel)); else marks.delete(mark(panel));
  }
  const types = (panel, text) => holds(panel, o.typing(panel.holds, text));
  function typed(panel) {
    const here = mark(panel, ''), marked = [...marks].filter((x) => x.startsWith(here)).map((x) => x.slice(here.length));
    return [...new Set([...marked, ...[...inWindow].filter(([, held]) => o.text(held)).map(([title]) => title)])];
  }
  return {
    labelBeside(labels) {
      const titles = labels.map((label) => label.replace(/[\u2060\u2063]$/, ''));
      let { title } = o;
      while (titles.includes(title)) title += '\u2064';
      return title;
    },
    restore(n, panel, draft = '') { panel.holds = o.typing(o.state(o.id(n)), draft); return o.restore(panel, panel.holds); },
    unsent(n, on) { const panel = o.live()[n - 1]; types(panel, on ? 'typed' : ''); post(panel, { type: o.tells, on }); },
    loads(panel) {
      const was = attribute(panel, 'was'), title = attribute(panel, 'tab');
      if (was !== undefined) { panel.holds = inWindow.get(was); post(panel, { type: 'was', state: panel.holds || null }); return; }
      if (panel.holds) holds(panel, panel.holds); else { inWindow.delete(title); marks.delete(mark(panel)); }
      const titles = typed(panel);
      post(panel, { type: 'ready', ...(titles.length ? { typed: titles } : {}) });
      // its item comes, or word that it couldn't be read
      const { id } = o.saved().find((e) => e.title === title);
      holds(panel, { ...o.state(id), ...panel.holds });
    },
    hears(panel, m) { if (m.type === 'typed') post(panel, { type: 'typed', typed: typed(panel) }); },
    types,
    text(n) { const panel = o.live()[n - 1]; return panel && panel.holds && o.text(panel.holds); },
    forgets() { inWindow.clear(); marks.clear(); },
    quits() { inWindow.clear(); },
    /** The page of the tab with this title is one that writes nothing down. */
    wroteNothing(title) { inWindow.delete(title); for (const x of marks) if (x.endsWith(':' + title)) marks.delete(x); },
    /** The saved list has one more entry, first, which names no item. */
    listsNone() { o.saved().unshift({ id: '', title: '', paneled: false }); },
  };
}

/**
 * Tests in such tabs, of one kind `k` (oneTabPerKind's; one needs of it only what its tests use).
 * @returns each(title, messages, expected, run): run(t) once for every number of VS Code's messages, from none to
 *          `messages`, let in before the part's own timers run. The tabs are then `expected`, the names in each group, and
 *          the part, stopped, hears no more of them.
 */
function inTabs(test, k) {
  const after = async (ms) => { for (let gone = 0; gone < ms; gone += 5) { mock.timers.tick(5); await settle(); } };
  const timers = () => after(5);   // the part's own that are due
  const starts = async (how) => { await how(WAIT); await settle(); };
  return (title, messages, expected, run) => test(`one tab per kind: ${k.what} ${title}`, async () => {
    const got = {}, want = {};
    let hears = 0;
    for (let n = 0; n <= messages; n++) {
      const tabs = panelTabs(k.vscode, k.ui, k);
      const tellAll = async () => { tabs.tell(); await timers(); tabs.tell(); };
      const t = {
        tabs, n,
        /** A click, n of VS Code's messages let in, the part's timers, then the rest. */
        async click(item) { await k.open(item); tabs.tell(n); await timers(); await tellAll(); },
        /** A click all of whose messages are in before anything else. */
        async opened(item) { await k.open(item); await tellAll(); },
        /** k.unsent, a while before what comes next. */
        async unsent(nth, on) { k.unsent(nth, on); await tellAll(); },
        async reloads(lost) { tabs.windowReloads(lost); await starts(k.reload); },
        /** The window closes and opens again, and VS Code brings no tab back. */
        async reopens() { tabs.windowCloses(); await starts(k.reload); },
        /** The extensions restart; with `late`, VS Code tells of its tabs only once the part has started. */
        async restarts({ late = false } = {}) {
          tabs.extensionsRestart();
          const tell = late ? tabs.untold() : () => {};
          await starts(k.reload); tell();
        },
        /** He types in a tab left as the extensions restarted, or clears it (''). */
        types(name, text) { k.types(tabs.leftIn(name), text); },
        /** He shows a tab that waited, item n's, and its page comes back, with the draft it kept. */
        async shows(name, item, draft) { await k.restore(item, tabs.shows(name), draft); await tellAll(); },
        /** The wait after a reload, or since a tab came to the front, is over, and what the part does then is done. */
        async waited() { await t.passes(); await t.told(); },
        /** That wait is over, and VS Code has yet to tell of what the part did. */
        passes: () => after(WAIT + 100),
        told: tellAll,
      };
      mock.timers.enable({ apis: ['setTimeout'] });
      try {
        await starts(k.start);
        await run(t);
        got[`${n} told`] = tabs.list();
        want[`${n} told`] = expected;
      } finally { await k.stop(); hears += tabs.end(); mock.timers.reset(); }
    }
    assert.deepStrictEqual(got, want);
    assert.strictEqual(hears, 0, 'stopped, the part hears no more of the tabs');
  });
}

/**
 * @param k.what                what a click opens, for the tests' names ("a ticket")
 * @param k.label, k.viewType   its tab's
 * @param k.labelBeside(labels) the label of one more tab of the kind, with a title of its own, beside tabs with these
 * @param k.vscode, k.ui        the fake
 * @param k.start(wait)         the part, started afresh with nothing open, giving VS Code `wait` ms to bring tabs back
 * @param k.stop()              and stopped
 * @param k.stops()             it stops, and its tabs stay in the window
 * @param k.reload(wait)        the window closes, its tabs kept, and opens again
 * @param k.open(n)             a click on item n (1 to 4)
 * @param k.restore(n, panel, draft)   VS Code brings its tab back, shown, after a reload, its page having kept `draft`
 * @param k.unsent(n, on)       the page of the nth open tab has unsent text, or no longer has
 * @param k.listBefore(items)   the open tabs are ones an older version opened: the saved list is as it left it (before the
 *                              label's mark, those items' pages with a draft), and their pages wrote nothing down in the
 *                              window; without it, the tests of such tabs are left out
 * @param k.loads(panel)        the page set in the panel has loaded, and says what it does then
 * @param k.hears(panel, m)     its page hears a message
 * @param k.types(page, text)   he types in a page (the panel it was made in) whose words reach nobody, or clears it
 * @param k.text(n)             what the page of the nth open tab has in its box
 * @param k.forgets()           nothing is left of what the pages wrote down
 * @param k.quits()             only what outlasts a quit of VS Code is left of it
 * @param k.listsNone()         the saved list has one more entry, which names no item
 * @param k.addsFolder()        a folder is added to the workspace, and the extensions are about to restart: VS Code gives it
 *                              a storage of its own, with nothing the part kept for it in it
 * @param k.another()           what the pages show is no longer this window's to show (another account's)
 * @param k.signedIn(on)        the sign-in its items are read with: gone by the next start, or there again now
 */
function oneTabPerKind(test, k) {
  const each = inTabs(test, k);
  /** One of tabs an older version left. */
  const ofOlder = k.listBefore ? each : () => {};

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
    [['another view*'], ['opened 1*']], async ({ tabs, click, told }) => {
      tabs.put(1, 'another view'); tabs.put(1, 'waiting 1', k); tabs.put(2, 'waiting 2', k);
      await k.restore(1, k.vscode.window.createWebviewPanel(k.viewType, tabs.label(), 2, {}));
      await told();
      assert.deepStrictEqual(tabs.list(), [['another view', 'waiting 1*'], ['waiting 2', 'opened 1*']], 'as after a reload');
      await click(1);
    });

  // which of the tabs is its own is a guess, as VS Code tells of a tab's new title late: a wrong one must never cost what
  // he typed
  each('in front with unsent work, clicked again, closes none', 2,
    [['waiting 1*'], ['waiting 2', 'opened 1*']], async ({ tabs, click, unsent }) => {
      tabs.put(1, 'waiting 1', k); tabs.put(2, 'waiting 2', k);
      await k.restore(1, k.vscode.window.createWebviewPanel(k.viewType, tabs.label(), 2, {}));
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

  // the tab in front isn't its own then, and its own is one of those to close
  each('clicked again just as he shows one that waits, before VS Code has told that it is behind that one: it stays', 3,
    [['opened 1*'], []], async ({ tabs, click, opened }) => {
      await opened(1); tabs.put(1, 'waiting', k); tabs.turnsTo('opened 1');
      await k.restore(2, tabs.shows('waiting'));
      await click(1);
    });

  // Its page keeps an unsent draft over a reload, in its tab. Found on 2026-12-23: the drafts of tabs not shown since
  // were known by their threads alone, and tab and thread couldn't be matched, so such a tab was closed, the draft with
  // it, by the second click on another thread, or once its own had been opened again and closed.
  {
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

    /** Items 1 and 2 are open, the first with a draft, behind another view, and the window has reloaded: both wait. */
    const bothWait = async (t, before = () => {}) => {
      await t.opened(1); await t.unsent(1, true); await t.opened(2); before();
      t.tabs.put(1, 'another view'); await t.reloads();
    };

    each("with a draft, and another, both waiting to be shown since a reload, that one closed: neither is opened again", 0,
      [['opened 1', 'another view*'], []], async (t) => { await bothWait(t); t.tabs.closes('opened 2'); await t.waited(); });

    // the version before a tab's title was its own labelled them all alike, but for the mark
    ofOlder('with a draft, and another with none, labelled alike but for its mark, both waiting since a reload: it stays as one opens', 3,
      [['opened 1', 'another view', 'opened 3*'], []], async (t) => {
        await bothWait(t, () => { t.tabs.labelled('opened 1', DRAFT); t.tabs.labelled('opened 2'); k.listBefore([]); });
        await t.click(3);
      });

    // Versions before the label's mark kept the word of a draft in the saved list alone, by its thread, and no label
    // told of one: in a window that reloads from such a version into this one, any tab from then may have it. So those
    // stay until that draft has been seen, or none of them is left, and only those: found on 2026-12-23, while all that
    // waited stayed, one more tab was left with each reload.
    const older = (title) => `with a draft from a version before the mark, ${title}`;
    /** Such a version left two tabs behind another view, item 2's (`opened 1`) and item 1's (`opened 2`), the second
     *  with a draft, or those of `drafts`, and the window has reloaded: both wait. */
    const leftBefore = async (t, drafts = [1]) => {
      await t.opened(2); await t.unsent(1, true); await t.opened(1); t.tabs.put(1, 'another view');
      for (const name of ['opened 1', 'opened 2']) t.tabs.labelled(name);
      k.listBefore(drafts);
      await t.reloads();
    };
    /** A file comes in front, and the window reloads: no tab of this kind is shown. */
    const behind = async (t, file) => { t.tabs.put(1, file); await t.reloads(); };
    /** He shows the tab with the draft from then, and sends it or clears it. */
    const seen = async (t) => { await t.shows('opened 2', 1, 'typed'); await t.unsent(1, true); await t.unsent(1, false); };

    ofOlder(older('not shown over two more reloads: the tabs from then stay, and those opened since go'), 3,
      [['opened 1', 'opened 2', 'another view', 'file 1', 'file 2', 'opened 7*'], []], async (t) => {
        await leftBefore(t);
        for (const file of ['file 1', 'file 2']) { await t.opened(3); await t.opened(4); await behind(t, file); }
        await t.click(3);
      });

    ofOlder(older('not shown since, and one opened since clicked again behind a file, then another: the tabs from then stay'), 3,
      [['opened 1', 'opened 2', 'another view', 'file', 'opened 4*'], []], async (t) => {
        await leftBefore(t); await t.opened(3); t.tabs.put(1, 'file');
        await t.click(3); await t.click(4);
      });

    for (const [which, item] of [['another', 2], ['another of the same one, without it,', 1]]) {
      ofOlder(older(`${which} from then shown first, then one opened: its tab stays`), 3,
        [['opened 2', 'another view', 'opened 3*'], []], async (t) => { await leftBefore(t); await t.shows('opened 1', item); await t.click(3); });
    }

    ofOlder(older("not brought back, and another from then shown: it is opened again"), 0,
      [['opened 1', 'another view', 'opened 3*'], []], async (t) => {
        await leftBefore(t); await t.reloads('opened 2'); await t.shows('opened 1', 2); await t.waited();
      });

    ofOlder(older('and another with one: that one shown and sent after one more reload, the first\'s tab stays'), 3,
      [['opened 2', 'another view', 'file', 'opened 4*'], []], async (t) => {
        await leftBefore(t, [2, 1]); await t.opened(3); await behind(t, 'file');
        await t.shows('opened 1', 2, 'typed'); await t.unsent(1, true); await t.unsent(1, false);
        await t.click(4);
      });

    ofOlder(older('shown while a newer one is typed: it goes, and after a reload so do the rest from then as one opens'), 3,
      [['another view', 'file', 'opened 4*'], []], async (t) => {
        await leftBefore(t); await t.opened(1); await t.unsent(1, true);
        await t.shows('opened 2', 1, 'typed'); await t.unsent(1, false);
        await behind(t, 'file'); await t.click(3);
      });

    ofOlder(older('opened again while its tab waits, then another, and one more after a reload: its tab stays'), 3,
      [['opened 1', 'opened 2', 'another view', 'file', 'opened 5*'], []], async (t) => {
        await leftBefore(t); await t.click(1); await t.click(3);
        await behind(t, 'file'); await t.click(4);
      });

    ofOlder(older('opened again while its tab waits, and closed, then another after a reload: its tab stays'), 3,
      [['opened 1', 'opened 2', 'another view', 'file', 'opened 4*'], []], async (t) => {
        await leftBefore(t); await t.opened(1); t.tabs.closes('opened 3');
        await behind(t, 'file'); await t.click(3);
      });

    ofOlder(older('opened again and left with a newer one, which he sends after a reload: the older one\'s tab stays'), 3,
      [['opened 1', 'opened 2', 'another view', 'file', 'opened 4*'], []], async (t) => {
        await leftBefore(t); await t.opened(1); await t.unsent(1, true); await behind(t, 'file');
        await t.shows('opened 3', 1, 'newer'); await t.unsent(1, true); await t.unsent(1, false);
        await t.click(3);
      });

    ofOlder(older('shown since, stays over one more reload, and the rest from then go'), 3,
      [['opened 2', 'another view', 'file', 'opened 3*'], []], async (t) => {
        await leftBefore(t); await t.shows('opened 2', 1, 'typed'); await t.unsent(1, true);
        await behind(t, 'file'); await t.click(3);
      });

    ofOlder(older('sent or cleared since: the tabs from then go as another opens'), 3,
      [['another view', 'opened 3*'], []], async (t) => { await leftBefore(t); await seen(t); await t.click(3); });

    ofOlder(older('sent or cleared since, and none opened before a reload: the tabs from then go as one opens'), 3,
      [['another view', 'file', 'opened 3*'], []], async (t) => { await leftBefore(t); await seen(t); await behind(t, 'file'); await t.click(3); });

    ofOlder(older("its tab closed before it was shown: another from then stays until he has shown it, and those opened since go"), 3,
      [['another view', 'file', 'opened 5*'], []], async (t) => {
        await leftBefore(t); t.tabs.closes('opened 2'); await t.opened(3);
        await behind(t, 'file'); await t.opened(4);
        assert.deepStrictEqual(t.tabs.list(), [['opened 1', 'another view', 'file', 'opened 4*'], []]);
        await t.shows('opened 1', 2); await t.click(3);
      });

    ofOlder(older("and no other from then, closed before it was shown: it isn't opened again"), 0,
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

    ofOlder(older("shown and closed since: one opened meanwhile, its tab waiting after a reload, isn't opened beside it"), 0,
      [['another view', 'opened 3', 'file*'], []], async (t) => { await onlyNewer(t); await t.waited(); });

    ofOlder(older("shown and closed since: one opened meanwhile, closed before it was shown after a reload, isn't opened again"), 0,
      [['another view', 'file*'], []], async (t) => {
        await onlyNewer(t); t.tabs.closes('opened 3');
        await t.reloads(); await t.waited();
      });

    ofOlder(older("closed before it was shown: of two opened since, one VS Code didn't bring back after a reload is opened again"), 0,
      [['another view', 'opened 4', 'opened 5*'], []], async (t) => {
        await leftBefore(t); t.tabs.closes('opened 1');
        await t.opened(3); await t.unsent(1, true); await t.opened(4); t.tabs.closes('opened 2');
        await t.reloads('opened 3'); await t.shows('opened 4', 4);
        await t.waited();
      });

    ofOlder(older("opened again and left with a newer one as the extensions restart, which he sends once it came back: the older one's tab stays"), 0,
      [['opened 1', 'opened 2', 'another view', 'opened 5*'], []], async (t) => {
        await leftBefore(t); await t.opened(1); await t.unsent(1, true);
        await t.restarts(); await t.waited();
        assert.deepStrictEqual(t.tabs.list(), [['opened 1', 'opened 2', 'another view', 'opened 4*'], []]);
        await t.unsent(1, false); await t.click(3);
      });
  }

  // Found on 2026-12-23: the extensions had restarted under an open tab, which looked as before, and the reply typed in it
  // went with it as the next one opened. Its page writes what it holds down in the window too, where a new page can read
  // it; and a tab in front that VS Code gives no page is one of those left so.
  {
    const left = (title) => `open as the extensions restart, ${title}`;
    /** Item 1 is open, with a draft or none, and the extensions restart. */
    const restarted = async (t, draft) => { await t.opened(1); if (draft) await t.unsent(1, true); await t.restarts(); };

    each(left('comes back by itself, in its place'), 0,
      [['opened 2*'], ['another view*']], async (t) => {
        t.tabs.put(2, 'another view');
        await restarted(t); await t.waited();
        assert.deepStrictEqual([t.tabs.list(), k.text(1), t.tabs.took], [[['opened 2*'], ['another view*']], '', false], 'and the cursor stays');
        await t.click(1);   // it is that item's
      });

    each(left('comes back, and goes as another opens'), 0,
      [['opened 3*'], []], async (t) => { await restarted(t); await t.waited(); await t.click(2); });

    each(left('VS Code telling of the tabs only once the part has started: it comes back all the same'), 0,
      [['opened 2*'], []], async (t) => { await t.opened(1); await t.restarts({ late: true }); await t.waited(); });

    each(left('a reply typed in it since: it comes back with that, and stays as another opens'), 3,
      [['opened 2', 'opened 3*'], []], async (t) => {
        await restarted(t); t.types('opened 1', 'typed since'); await t.waited();
        assert.deepStrictEqual([t.tabs.list(), k.text(1)], [[['opened 2*'], []], 'typed since']);
        await t.click(2);
      });

    each(left('its draft cleared since: it comes back with none, and goes as another opens'), 0,
      [['opened 3*'], []], async (t) => {
        await restarted(t, true); t.types('opened 1', ''); await t.waited();
        assert.strictEqual(k.text(1), '');
        await t.click(2);
      });

    each(left('and again once it came back: what he typed after each is there'), 0,
      [['opened 3*'], []], async (t) => {
        await restarted(t); t.types('opened 1', 'typed since'); await t.waited();
        await t.restarts(); t.types('opened 2', 'typed since, and more'); await t.waited();
        assert.strictEqual(k.text(1), 'typed since, and more');
      });

    each(left('nothing typed in it since, and another clicked at once: it goes'), 3,
      [['opened 2*'], []], async (t) => { await restarted(t); await t.click(2); });

    each(left('a reply typed in it since, and others clicked at once: it stays, and comes back once he turns to it'), 3,
      [['opened 3', 'opened 4*'], []], async (t) => {
        await restarted(t); t.types('opened 1', 'typed since');
        await t.click(2); await t.click(3);
        assert.deepStrictEqual(t.tabs.list(), [['opened 1', 'opened 3*'], []]);
        t.tabs.turnsTo('opened 1'); await t.waited();
        assert.strictEqual(k.text(2), 'typed since');
      });

    each(left('a reply typed in it since, another clicked at once, and the reply cleared: it stays until one more opens'), 0,
      [['opened 3*'], []], async (t) => {
        await restarted(t); t.types('opened 1', 'typed since'); await t.click(2);
        t.types('opened 1', ''); k.loads(k.ui.panels.at(-1)); await t.told();   // the second's page loads again, as in a window of its own
        assert.deepStrictEqual(t.tabs.list(), [['opened 1', 'opened 2*'], []]);
        await t.click(3);
      });

    each(left("a reply typed in it since, and clicked again at once: the one with the reply takes the new one's place"), 0,
      [['opened 3*'], []], async (t) => {
        await restarted(t); t.types('opened 1', 'typed since'); await t.click(1);
        assert.deepStrictEqual(t.tabs.list(), [['opened 1', 'opened 2*'], []]);
        t.tabs.turnsTo('opened 1'); await t.waited();
        assert.strictEqual(k.text(1), 'typed since');
      });

    each(left('a reply typed in it since, and a newer one in the same, clicked again: both stay until the newer is sent'), 0,
      [['opened 4*'], []], async (t) => {
        await restarted(t); t.types('opened 1', 'older'); await t.click(1); await t.unsent(1, true);
        t.tabs.turnsTo('opened 1'); await t.waited();
        assert.deepStrictEqual([t.tabs.list(), k.text(1)], [[['opened 1', 'opened 2*'], []], 'typed']);
        await t.unsent(1, false);
        t.tabs.turnsTo('opened 1'); await t.waited();
        assert.strictEqual(k.text(1), 'older');
      });

    each(left('a reply typed in it since and cleared, and a newer one in the same, clicked again: it goes as he turns to it'), 0,
      [['opened 2*'], []], async (t) => {
        await restarted(t); t.types('opened 1', 'older'); await t.click(1); await t.unsent(1, true);
        t.types('opened 1', ''); t.tabs.turnsTo('opened 1'); await t.waited();
        assert.strictEqual(k.text(1), 'typed');
      });

    /** Items 1 to `last` are open, with nothing typed in any, and the extensions restart; from item 2 on in column 2
     *  with `beside`. */
    const allRestarted = async (t, last, beside) => {
      for (let item = 1; item <= last; item++) { await t.opened(item); await t.unsent(item, true); if (beside) t.tabs.opensIn = 2; }
      for (let nth = 1; nth <= last; nth++) await t.unsent(nth, false);
      await t.restarts();
    };

    for (const typed of [[], ['opened 1'], ['opened 3'], ['opened 2', 'opened 3']]) {
      each(`and two others open as the extensions restart, a reply typed since in ${typed.join(' and ') || 'none'}, and another clicked at once: the rest go`, 3,
        [[...typed, 'opened 4*'], []], async (t) => {
          await allRestarted(t, 3); for (const name of typed) t.types(name, 'typed since');
          await t.click(4);
        });
    }

    for (const [text, stays] of [['a reply', ['opened 1']], ['nothing', []]]) {
      each(left(`${text} typed in it since, left for a file, and the one beside it clicked again: it ${stays.length ? 'stays' : 'goes'}`), 3,
        [[...stays, 'file*'], ['opened 3*']], async (t) => {
          await allRestarted(t, 2, true); if (stays.length) t.types('opened 1', 'typed since');
          t.tabs.put(1, 'file'); await t.waited();
          assert.deepStrictEqual(t.tabs.list(), [['opened 1', 'file*'], ['opened 3*']]);
          await t.click(2);
        });
    }

    each(left('nothing typed in it since, and another clicked at once into the column beside: it goes, and the cursor stays'), 3,
      [['opened 2*'], ['file*']], async (t) => {
        t.tabs.put(2, 'file'); t.tabs.opensIn = 2; await restarted(t); t.tabs.opensIn = 1;
        await t.click(2);
        assert.strictEqual(t.tabs.jumped, false);
      });

    each(left('a reply typed in it since, and another clicked at once into the column beside: it comes back by itself'), 3,
      [['opened 2*'], ['file', 'opened 3*']], async (t) => {
        t.tabs.put(2, 'file'); t.tabs.opensIn = 2; await restarted(t); t.tabs.opensIn = 1;
        t.types('opened 1', 'typed since'); await t.click(2); await t.waited();
        assert.deepStrictEqual([k.text(2), t.tabs.jumped], ['typed since', false]);
      });

    each(left('nothing typed in it since, and another clicked, all tabs told of anew before its page loads: it goes'), 0,
      [['opened 4*'], []], async (t) => {
        await allRestarted(t, 3); await k.open(4); t.tabs.tell(3); t.tabs.retold(); await t.told();
      });

    for (const [what, then] of [['the window reloads', () => {}], ['VS Code quits and starts again', () => k.quits()]]) {
      each(left(`a reply typed in it since, left for a file, and ${what}: it stays as another opens`), 3,
        [['opened 1', 'file', 'opened 2*'], []], async (t) => {
          await restarted(t); t.types('opened 1', 'typed since'); t.tabs.put(1, 'file');
          await t.reloads(); then(); await t.click(2);
        });
    }

    // Found in the review of this: what the part kept for the workspace is gone then, so a page can't be known by it.
    for (const [text, stays] of [['a reply', ['opened 1']], ['nothing', []]]) {
      each(left(`as they do when a folder is added to the workspace, ${text} typed in it since, left for a file: it ${stays.length ? 'stays' : 'goes'} as another opens`), 3,
        [[...stays, 'file', 'opened 2*'], []], async (t) => {
          await t.opened(1); k.addsFolder(); await t.restarts();
          if (stays.length) t.types('opened 1', 'typed since');
          t.tabs.put(1, 'file'); await t.click(2);
        });
    }

    each(left('as they do when a folder is added to the workspace, a reply typed in it since: it comes back with that'), 0,
      [['opened 2*'], []], async (t) => {
        await t.opened(1); k.addsFolder(); await t.restarts();
        t.types('opened 1', 'typed since'); await t.waited();
        assert.strictEqual(k.text(1), 'typed since');
      });

    each(left('left for a file before it came back: nothing opens over the file'), 0,
      [['opened 1', 'file*'], []], async (t) => { await restarted(t); t.tabs.put(1, 'file'); await t.waited(); });

    each(left("closed before it came back, isn't opened again"), 0,
      [['another view*'], []], async (t) => {
        t.tabs.put(1, 'another view');
        await restarted(t); t.tabs.closes('opened 1'); await t.waited();
      });

    each('with a draft, behind a file as the extensions restart, stays as another opens, and comes back once he turns to it', 0,
      [['file', 'opened 2', 'opened 3*'], []], async (t) => {
        await t.opened(1); await t.unsent(1, true); t.tabs.put(1, 'file');
        await t.restarts(); await t.waited(); await t.click(2);
        assert.deepStrictEqual(t.tabs.list(), [['opened 1', 'file', 'opened 2*'], []]);
        t.tabs.turnsTo('opened 1'); await t.waited();
        assert.strictEqual(k.text(2), 'typed');
      });

    each('and another, each in front of its column as the extensions restart, come back each with its own', 0,
      [['opened 3*'], ['opened 4*']], async (t) => {
        await t.opened(1); await t.unsent(1, true); t.tabs.opensIn = 2; await t.opened(2);
        await t.restarts(); t.types('opened 1', 'to the first'); t.types('opened 2', 'to the second'); await t.waited();
        assert.deepStrictEqual([k.text(1), k.text(2)], ['to the first', 'to the second']);
      });

    each('and another, each in front of its column as the extensions restart, nothing in the window: each comes back as its own', 0,
      [['opened 3*'], []], async (t) => {
        await allRestarted(t, 2, true); k.forgets(); await t.waited();
        assert.deepStrictEqual(t.tabs.list(), [['opened 3*'], ['opened 4*']]);
        await t.click(1);   // the first is that item's
      });

    each('and another, each in front of its column as the extensions restart, a third clicked as new ones are on their way to both places: the rest go', 6,
      [['opened 5*'], []], async (t) => {
        await allRestarted(t, 2, true); await t.passes(); t.tabs.tell(t.n);
        t.tabs.opensIn = 1; await t.click(3);
      });

    each('and another, each in front of its column as the extensions restart, the second left for a file before it came back: nothing opens over the file', 0,
      [['opened 3*'], ['opened 2', 'file*']], async (t) => { await allRestarted(t, 2, true); t.tabs.put(2, 'file'); await t.waited(); });

    each('and another beside it, both with their pages, stay as they are', 0,
      [['opened 1*'], ['opened 2*']], async (t) => {
        await t.opened(1); await t.unsent(1, true); t.tabs.opensIn = 2; await t.opened(2); await t.waited();
        assert.strictEqual(k.ui.panels.length, 2, 'and no new one was tried');
      });

    each('opened, and closing for another as long after as a tab waits for its page: it is not taken for one left', 0,
      [['opened 2*'], []], async (t) => {
        await t.opened(1); await k.open(2); await t.waited();   // VS Code has yet to tell of the closing as that wait ends
        assert.strictEqual(k.ui.panels.length, 2, 'and no new one was tried');
      });

    each('waiting to be shown since a reload, shown just as another is clicked, before that one has loaded: it stays', 0,
      [['opened 1*', 'another view', 'opened 2'], []], async (t) => {
        await t.opened(1); t.tabs.put(1, 'another view'); await t.reloads();
        await k.open(2); t.tabs.tell(3);
        await t.shows('opened 1', 1);
      });

    // its page comes back with a title of its own at last, and VS Code tells of that a moment later
    for (const [what, mark, draft] of [['', '', ''], ['marked as one with no draft, ', CLEAN, ''], ['with a draft from before the mark, ', '', 'typed']]) {
      ofOlder(`of a version that labelled them alike, ${what}waiting since a reload, shown just as another is clicked, before that one has loaded: it stays, and the rest that wait go`, 0,
        [['opened 1*', 'another view', 'opened 2'], []], async (t) => {
          await t.opened(1); t.tabs.labelled('opened 1', mark); k.listBefore(draft ? [1] : []);
          t.tabs.put(1, 'another view'); await t.reloads(); t.tabs.put(2, 'waiting', k);
          await k.open(2); t.tabs.tell(3);
          await t.shows('opened 1', 1, draft);
        });
    }

    each('with a draft, waiting since a reload as the extensions restart, is left to VS Code, and the one in front comes back', 0,
      [['opened 1*', 'opened 3'], []], async (t) => {
        await t.opened(1); await t.unsent(1, true); await t.opened(2);
        await t.reloads(); await t.shows('opened 2', 2);
        await t.restarts(); await t.waited();
        assert.deepStrictEqual(t.tabs.list(), [['opened 1', 'opened 3*'], []]);
        await t.shows('opened 1', 1, 'typed');
      });

    each(left('closed as a new one is on its way to its place: that one goes too'), 0,
      [['another view*'], []], async (t) => {
        t.tabs.put(1, 'another view');
        await restarted(t); await t.passes(); t.tabs.closes('opened 1'); await t.told();
      });

    each(left('the part stopping as a new one is on its way to its place: that one goes, and the one left stays for the next start'), 0,
      [['opened 1*'], []], async (t) => { await restarted(t); await t.passes(); k.stops(); await t.told(); });

    each(left('nothing typed in it since, another clicked as a new one is on its way to its place: both go'), 3,
      [['opened 3*'], []], async (t) => { await restarted(t); await t.passes(); t.tabs.tell(t.n); await t.click(2); });

    each(left('a reply typed in it since, another clicked as a new one is on its way to its place: it stays, and comes back once he turns to it'), 3,
      [['opened 3', 'opened 4*'], []], async (t) => {
        await restarted(t); t.types('opened 1', 'typed since'); await t.passes(); t.tabs.tell(t.n);
        await t.click(2);
        assert.deepStrictEqual(t.tabs.list(), [['opened 1', 'opened 3*'], []]);
        t.tabs.turnsTo('opened 1'); await t.waited();
        assert.strictEqual(k.text(2), 'typed since');
      });

    each(left('a reply typed in it since, another clicked into the column beside as a new one is on its way to its place: it comes back by itself'), 3,
      [['opened 4*'], ['file', 'opened 3*']], async (t) => {
        t.tabs.put(2, 'file'); await restarted(t); t.types('opened 1', 'typed since');
        await t.passes(); t.tabs.tell(t.n); t.tabs.opensIn = 2;
        await t.click(2); await t.waited();
        assert.strictEqual(k.text(2), 'typed since');
      });

    each(left('all tabs told of anew as a new one is on its way to its place: it goes'), 0,
      [['opened 2*'], []], async (t) => { await restarted(t); await t.passes(); t.tabs.tell(3); t.tabs.retold(); await t.told(); });

    each(left("a new one on its way to its place for as long as a tab waits for its page: that one isn't taken for one left"), 0,
      [['opened 2*'], []], async (t) => {
        await restarted(t); await t.passes(); t.tabs.tell(3); await t.passes(); await t.told();
        assert.strictEqual(k.ui.panels.length, 1, 'and no other was tried');
      });

    each(left('with no sign-in to read its item with: it is left as it is until there is one'), 0,
      [['opened 2*'], []], async (t) => {
        k.signedIn(false); await restarted(t); t.types('opened 1', 'typed since'); await t.waited(); await t.waited();
        assert.deepStrictEqual([t.tabs.list(), k.ui.panels.length], [[['opened 1*'], []], 0], 'and no new one was tried');
        k.signedIn(true); await t.waited();
        assert.strictEqual(k.text(1), 'typed since');
      });

    each("with a draft, in front after a reload, VS Code so late with its page that another is on its way to its place: that one goes", 0,
      [['opened 1*'], []], async (t) => {
        await t.opened(1); await t.unsent(1, true); await t.reloads(); await t.passes();
        await t.shows('opened 1', 1, 'typed');
        assert.strictEqual(k.text(1), 'typed');
      });

    each(left("what it shows no longer this window's to show, as another account's: it closes"), 0,
      [['another view*'], []], async (t) => {
        t.tabs.put(1, 'another view'); await restarted(t); t.types('opened 1', 'typed since');
        k.another(); await t.waited();
      });

    // such a tab may have a page from a version that wrote nothing down in the window
    each(left('with nothing in the window: it comes back all the same'), 0,
      [['opened 2*'], []], async (t) => { await restarted(t); k.forgets(); await t.waited(); await t.click(1); });

    each(left('with a draft its label tells of, and nothing in the window: it is left, and stays as others open'), 0,
      [['opened 1', 'opened 4*'], []], async (t) => {
        await restarted(t, true); k.forgets(); await t.waited();
        assert.deepStrictEqual(t.tabs.list(), [['opened 1*'], []]);
        await t.click(2); await t.click(3);
      });

    ofOlder(left('with a draft from a version before the mark, and nothing in the window: it is left, and stays as others open'), 0,
      [['opened 1', 'opened 4*'], []], async (t) => {
        await t.opened(1); await t.unsent(1, true); t.tabs.labelled('opened 1'); k.listBefore([1]);
        await t.restarts(); await t.waited();
        assert.deepStrictEqual(t.tabs.list(), [['opened 1*'], []]);
        await t.click(2); await t.click(3);
      });

    each(left('with a draft its label tells of, and nothing in the window: it is tried once each time he turns to it'), 0,
      [['opened 1*'], ['another view*']], async (t) => {
        const tries = () => k.ui.panels.length;
        await restarted(t, true); k.forgets(); await t.waited();
        t.tabs.put(2, 'another view'); await t.waited();
        assert.strictEqual(tries(), 1);
        t.tabs.put(1, 'file'); t.tabs.closes('file'); t.tabs.turnsTo('opened 1'); await t.waited();
        assert.strictEqual(tries(), 2);
      });

    for (const [what, stays] of [['neither with a draft: they are left, and go', []], ['one with a draft, by its mark: they are left, and that one stays', ['opened 1']]]) {
      ofOlder(`and another, of a version that labelled them alike, with nothing in the window, ${what} as one opens`, 0,
        [[...stays, 'opened 3*'], []], async (t) => {
          await t.opened(1); await t.unsent(1, true); await t.opened(2);
          for (const name of ['opened 1', 'opened 2']) t.tabs.labelled(name, stays.includes(name) ? DRAFT : '');
          k.listBefore([]);
          await t.restarts(); await t.waited();
          assert.deepStrictEqual(t.tabs.list(), [['opened 1', 'opened 2*'], []]);
          await t.click(3);
        });
    }

    // Found in the review of this: that version's one title was the first of this one's too. Put back for a while in a
    // window where this one had run, it left a tab whose title a closed one had written its words under.
    for (const [draft, what, tab, text] of [[false, 'with no draft: it comes back, its box empty', 'opened 3*', ''], [true, 'with a draft, by its mark: it is left', 'opened 2*', undefined]]) {
      ofOlder(left(`in a tab of a version that labelled them alike, one of this version's closed with a draft before, ${what}`), 0,
        [[tab], []], async (t) => {
          await t.opened(1); await t.unsent(1, true); await t.opened(2); t.tabs.closes('opened 1');
          t.tabs.labelled('opened 2', draft ? DRAFT : ''); k.listBefore([]);
          await t.restarts(); await t.waited();
          assert.deepStrictEqual([t.tabs.list(), k.text(1)], [[[tab], []], text]);
          if (!draft) await t.click(2);   // it is that item's
        });
    }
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

  // the second click comes before VS Code has told of the tab the first one opened: which tab is its own can't be told then
  each('clicked twice at once stays, and those waiting go', 3, [['opened 1*'], []], async ({ tabs, n, click }) => {
    tabs.put(1, 'waiting 1', k); tabs.put(2, 'waiting 2', k);
    await k.open(1); tabs.tell(n);
    await click(1);
  });

  each('gives way to another clicked at once', 3, [['opened 2*'], []], async ({ tabs, n, click }) => {
    await k.open(1); tabs.tell(n);
    await click(2);
  });

  // the part opens again itself what VS Code didn't bring back: he clicked nothing, so nothing closes
  each('and another, both opened again after a reload, stay', 0,
    [['opened 3', 'opened 4*'], []], async ({ tabs, opened, reopens, waited }) => {
      await opened(1); k.unsent(1, true); await opened(2); k.unsent(2, true);
      await reopens(); await waited();
      assert.strictEqual(tabs.took, false, 'and the cursor stays');
    });

  each("opened, and an entry in the saved list that names none: a reload that brings no tab back opens that one again, and nothing for the other", 0,
    [['opened 2*'], []], async ({ opened, reopens, waited }) => { await opened(1); k.listsNone(); await reopens(); await waited(); });

  each("opened, one that waits closed by its cross: a reload that doesn't bring the first back opens it again", 0,
    [['opened 2*'], []], async ({ tabs, opened, reopens, waited }) => {
      await opened(1); tabs.put(1, 'waiting', k); tabs.closes('waiting');
      await reopens(); await waited();
    });

  each("opened after a reload: one VS Code didn't bring back isn't opened again beside it, nor after the next", 0,
    [['waiting 2', 'another view*'], []], async ({ tabs, click, opened, reopens, waited }) => {
      await opened(1);
      await reopens(); await click(2); await waited();
      assert.deepStrictEqual(tabs.list(), [['opened 2*'], []]);
      await reopens(); tabs.put(1, 'waiting 2', k); tabs.put(1, 'another view');
      await waited();
    });
}

module.exports = { oneTabPerKind, keptPages, inTabs };
