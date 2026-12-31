'use strict';
// Whether the user is in a chat's tab (note 221, "The keyboard in a new tab"): its box has the keyboard only then, as Enter
// sends what is typed there. VS Code tells an extension which tab is in front, and not where the keyboard is. And it
// brings a tab to the front by itself too, as its page takes the focus late: he may be writing in a file by then. So he
// is in a tab from when he opens it, or it is shown to him, until another tab is in front. That it is in front once more is
// his coming back only when its page has said, since he left, that it is without the focus: whatever VS Code gave it before
// that has come by then ("The keyboard in a chat he comes back to").

// how long he is taken to be in a tab, and not in a terminal, say: after it came to the front, and after its page was there
// or had VS Code's focus
const TAB_MS = 5000, PAGE_MS = 1000;
// how long after a tab came to the front VS Code may put a page in front of it by itself: mostly within 0.44 s. On a very
// busy machine it was seen up to 2.2 s after it where he opened the chat by a click in that page (fromPage), and up to
// 2.8 s in a window that had just started, which is left at that
const COMES_MS = 500;

/** Whether an editor tab is a web page's, as Get started's is: a file has a `uri`, and a drawing's own editor too. */
const isPage = (t) => typeof t?.input?.viewType === 'string' && !t.input.uri;

/**
 * Where he is among the tabs of this window's chats, by the clock `now`. `givesFocus()`: whether VS Code gives a page that
 * has just loaded its focus only where he is still in the tab. `isChat(tab)`: whether an editor tab is a chat's.
 */
function createStays({ vscode, now, givesFocus, isChat }) {
  let his = null, clicks = 0;   // the chat's tab he is in; how many runs of fromPage are under way
  const front = () => vscode.window.tabGroups.activeTabGroup?.activeTab;
  // A tab that isn't his is in front, and no page either: with a page in front of his he has gone on from there
  const goneOn = () => { if (his && !his.active()) his.gone(); };
  return {
    /** Whether he is taken to be in a chat's tab now, and not in a terminal or a box of VS Code's own. */
    inChat: () => !!his && his.lately(),
    /**
     * `open` opens a chat, or shows one, for a click in a page that is no chat's (Get started's, a ticket's). On a busy
     * machine VS Code takes that page to be in front again seconds later, or gives the chat's page no focus at all.
     */
    async fromPage(open) { clicks += 1; try { return await open(); } finally { clicks -= 1; } },
    /**
     * VS Code's word of a change among its tabs, `opened` being new ones, or its groups. It says nothing to a chat's own
     * tab as he goes on from a page in front of it to a file, nor as that tab opens in a group that is there already.
     */
    tabsChanged({ opened = [] } = {}) {
      if (opened.some(isChat)) his?.opened();
      if (front() && !isPage(front())) goneOn();
    },
    /**
     * For the tab `panel`, which opens in front of him, or behind what he is in. `tell` sends its page a `frame` message:
     * `left`, how many times he has left the tab by now. It gives:
     * - there: whether he is in it; null while he hasn't come to it.
     * - gone(): he has left it.
     * - heard(msg): a `frame` message of its page. `away`: it is without VS Code's focus, and had been told that number.
     *   `clicked`: he has clicked in it.
     * - fromPage(): whether he came to it by a click in a page, and is taken to be in it now.
     * - shown(): it is shown to him now, with VS Code's focus.
     * - ready(): its page is there.
     * - focused(): its page has VS Code's focus. True if that is his, and not one that comes after he has left.
     */
    stayIn(panel, inFront, tell) {
      let come = false, out = false, lefts = 0, since = 0, till = 0, begun = false, told = false, fronted = false, page = clicks > 0;
      const starts = () => { since = now(); till = since + TAB_MS; };
      const came = () => { if (his !== stay) his?.gone(); his = stay; come = true; out = false; starts(); };
      const notHis = () => { if (his === stay) his = null; };
      const left = () => { notHis(); if (come && !out && !panel.active) tell({ left: ++lefts }); };
      // The page that he opened the chat from can be in front again for a moment, and he hasn't gone there: VS Code learns
      // late that it was given the focus, or gives it that once more as it is brought to the front
      const byItself = () => his === stay && panel.visible && now() < (page ? till : since + COMES_MS) && isPage(front()) && !isChat(front());
      // A page that is long in coming is given the focus wherever he is by then, but for givesFocus. And what VS Code does
      // by itself is over before his seconds in the tab are
      const says = () => { if (now() >= till && !(panel.active && (begun || givesFocus()))) left(); begun = true; };
      const stay = {
        active: () => panel.active,
        gone: left,
        // On a busy machine VS Code opens a tab seconds after it was asked to, and his seconds in it start with the first
        // word of that. A later one may be of another chat's tab, or of this one in front once more by itself
        opened() { if (!begun && !told) starts(); told = true; },
        get there() { return his === stay || (come ? false : null); },
        lately: () => his === stay && now() < till,
        fromPage: () => page && stay.lately(),
        shown() {
          page = clicks > 0;
          if (!panel.active) told = fronted = false;
          if (his === stay || panel.active) came(); else { his?.gone(); come = false; }
        },
        ready() { says(); till = Math.min(till, now() + PAGE_MS); },
        focused() { says(); till = now() + PAGE_MS; return his === stay; },
        // Where the tab is in front already he is back in it, but he may have gone on to a terminal: he is taken to be in the
        // chat only once its page has the focus
        heard({ away, clicked }) {
          if (his === stay || !(clicked || (come && away === lefts))) return;
          out = true; page = false;
          if (panel.active) { came(); till = now(); }
        },
      };
      if (inFront) came();
      panel.onDidChangeViewState(() => {
        if (!panel.active) { if (!byItself()) left(); return; }
        goneOn();
        if (!come || out) came();
        stay.opened();
        if (!fronted) { since = now(); fronted = true; }   // on a busy machine well after VS Code's first word on the tab
      });
      panel.onDidDispose(notHis);   // which has no `active` any more, nor a page
      return stay;
    },
  };
}

module.exports = { createStays };
