'use strict';
// Where the keyboard is, by the word of Agentic Works' own pages: each tab and side bar says when it has it and when it
// hasn't any more (note 150). Two things that VS Code gets wrong are put right with that, for every part at once:
//
// - Whether the window is in front (`vscode.window.state.focused`). VS Code looks once, as the window comes to the front,
//   at times a moment too early, and then says "no" for as long as he stays there. The parts look for news four times less
//   often then, and a meeting's dialog doesn't come up.
// - The keyboard in a tab that opens. Up to 1.149 VS Code gives it to a page that is still on its way, and loses it when
//   the page is there within 50 ms of that: it is nowhere then, until he clicks in the page.
const { addToPages } = require('./pageScript');

const KEYBOARD = 'agenticWorks.keyboard';
const ASK = 'workbench.action.focusActiveEditorGroup';
// A tab on a chat sees to its own keyboard (note 221): it has a box, in which Enter sends what is typed
const CHATS = ['perch.session', 'perch.shared'];
const HOLD_MS = 1000;    // how long a change that only a page tells of has to last: the keyboard goes from page to page too
const MOVED_MS = 1000;   // how long after a click elsewhere in the window a page can lose the keyboard to it
const COMES_MS = 75, OPENS_MS = 5000;   // how long the page of a new tab has to get it by itself, and how long the tab is new

/** In the page. Its document can say no at first as the window comes to the front, so it is asked once more. */
function tells(say) {
  let had, later;
  const look = () => { const has = document.hasFocus(); if (has !== had) say(had = has); };
  window.addEventListener('focus', () => { look(); later = setTimeout(look, 250); });
  window.addEventListener('blur', () => { clearTimeout(later); if (had) say(had = false); });
  look();
}

function createKeyboard({ vscode, log }) {
  const w = vscode.window, has = new Set(), undo = [];   // has: the pages with the keyboard
  let changed = () => {}, off = false;   // changed: told of each change in `has`
  const guard = (f) => { try { return f(); } catch (e) { log(e); } };
  /** Puts `now` in the place of what VS Code has under `name`, where it has that, till dispose. Whether it could. */
  const replace = (name, now) => guard(() => {
    const was = Object.getOwnPropertyDescriptor(w, name);
    if (!was) return false;
    Object.defineProperty(w, name, now);
    undo.push(() => Object.defineProperty(w, name, was));
    return true;
  });

  // from 1.150 on VS Code gives a new tab's page the keyboard by itself, once it is there
  const [major, minor] = String(vscode.version).split('.').map(Number), asks = major === 1 && minor < 150;

  /** Follows the keyboard in the page of `on`, a tab's panel or a side bar's view; `opened`: he has just opened the tab. */
  const watch = (on, opened) => guard(() => {
    const { webview } = on;
    let till = opened && asks ? Date.now() + OPENS_MS : 0, timer;   // till when it may be asked for
    const lost = () => { if (has.delete(webview)) changed(); };
    (on.onDidChangeViewState || on.onDidChangeVisibility)(() => { if (!on.visible) lost(); });
    on.onDidDispose(() => { clearTimeout(timer); lost(); });
    addToPages(webview, KEYBOARD, tells, (value) => {
      clearTimeout(timer);
      if (value) { till = 0; has.add(webview); changed(); return; }
      lost();
      timer = setTimeout(() => {
        if (off || Date.now() >= till || !on.active || has.size) return;
        till = 0;
        Promise.resolve(vscode.commands.executeCommand(ASK)).catch(log);
      }, COMES_MS);
    });
  });

  const create = w.createWebviewPanel, register = w.registerWebviewViewProvider;
  replace('createWebviewPanel', { value: (type, title, show, options) => {
    const panel = create.call(w, type, title, show, options);
    watch(panel, !show?.preserveFocus && !CHATS.includes(type));
    return panel;
  } });
  replace('registerWebviewViewProvider', { value: (id, provider, options) => register.call(w, id, {
    resolveWebviewView: (view, ...more) => { watch(view); return provider.resolveWebviewView(view, ...more); },
  }, options) });

  /**
   * In front is a window that VS Code says is, one with the keyboard in a page, and one in which he has clicked or typed
   * outside of a page while VS Code said "no": for as long as it knows of that (`active`, 40 to 70 s after the last click
   * or key), or till a page gets or loses the keyboard by something else than that click. He may have left right after
   * that click, so `sure` goes by the first two alone: it is for what counts as read or seen.
   */
  function correct() {
    const theirs = Object.getOwnPropertyDescriptor(w, 'state');
    if (!theirs) return;
    const real = () => theirs.get.call(w), told = new vscode.EventEmitter();
    let { active } = real(), clickedAt = 0, timer = null;
    const word = () => {
      const is = real(), sure = is.focused || has.size > 0;
      return { ...is, focused: sure || (is.active && clickedAt > 0), sure };
    };
    let said = word().focused;
    const look = () => {
      const is = real(), now = Date.now();
      if (is.focused) clickedAt = 0;
      else if (is.active && !active) clickedAt = now;
      else if (now - clickedAt > MOVED_MS) clickedAt = 0;
      active = is.active;
    };
    const say = () => { const is = word(); clearTimeout(timer); timer = null; said = is.focused; told.fire(is); };
    const settle = () => {
      if (word().focused === said) { clearTimeout(timer); timer = null; } else timer ??= setTimeout(say, HOLD_MS);
    };
    if (!replace('state', { get: word })) return;
    // VS Code's own word goes on at once, but for one that a page or a click shows to be wrong
    const sub = w.onDidChangeWindowState((is) => { look(); if (word().focused === is.focused) say(); else settle(); });
    changed = () => { look(); settle(); };
    undo.push(() => { sub.dispose(); told.dispose(); });
    replace('onDidChangeWindowState', { value: told.event });
  }
  guard(correct);

  return { watch, dispose() { off = true; for (const f of undo.splice(0)) guard(f); } };
}

module.exports = { createKeyboard };
