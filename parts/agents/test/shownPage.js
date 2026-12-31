'use strict';
// The page that a webview panel's stand-in (stubs.js) shows, run in jsdom: each HTML that the extension gives the panel
// is loaded, and its script runs. What the two say to each other is carried as VS Code does it: a moment later, in its
// order each way, and what is said to a page that is still loading waits for it. So a test can type in the box of a tab
// on another window's chat (note 225), and see where that is once its window has gone, or has come back.
const { JSDOM, VirtualConsole } = require('jsdom');

const CLOCK = 5000;   // ms that a page waits for its own window to say that it has a message (webview.js, TAKEN_WAIT)
const copy = (x) => JSON.parse(JSON.stringify(x));   // as it is after the way between the two

/**
 * The page of `panel`, from now on:
 * - $(sel), $$(sel): the first element there, and all;
 * - type(text): he types that in the box, in place of what is there; key(name, x): a key pressed in it, false where the
 *   page keeps it from doing what it does; paste(...names): pictures, each its name's letters; press(): the strip's
 *   button;
 * - box(): what is in the box, [words, pictures, files], the last two by name; strip(): [words, button] of the strip
 *   that shows, the button's '' where it has none; null for no strip; lost(): whether the page says that its own window
 *   doesn't hear it; lines(), answers(): his messages in the chat, and the agent's, by their words;
 * - late(): the page has waited long enough for its own window; focus(): VS Code gives it the focus;
 * - settled(): a promise, kept once nothing is on its way between the two;
 * - loads: how many pages there have been; `state`, what the page has VS Code keep.
 * An error of a page's script is thrown by the next of these. The page goes with its panel, and its clocks with it.
 */
function shown(panel) {
  const { webview } = panel, { postMessage, html: first } = webview, clocks = new Map(), errors = [];
  let dom = null, html = '', loading = false, waits = [], underway = 0, ids = 0;
  const later = (does) => { underway++; setImmediate(() => { underway--; does(); }); };
  const tell = (page, m) => later(() => { if (page === dom) page.window.dispatchEvent(new page.window.MessageEvent('message', { data: m })); });

  function load() {
    const said = new VirtualConsole(), old = dom;
    loading = false; P.loads++; clocks.clear();
    said.on('jsdomError', (e) => errors.push(e.detail || e));
    dom = new JSDOM(html.replace(/<meta http-equiv="Content-Security-Policy"[^>]*>/, ''), { runScripts: 'dangerously', pretendToBeVisual: true, virtualConsole: said, beforeParse(win) {
      const { setTimeout: wait, clearTimeout: stop } = win;
      win.setTimeout = (f, ms, ...a) => { if (ms !== CLOCK) return wait.call(win, f, ms, ...a); clocks.set(--ids, f); return ids; };
      win.clearTimeout = (x) => { if (!clocks.delete(x)) stop.call(win, x); };
      win.acquireVsCodeApi = () => ({
        postMessage: (m) => { const msg = copy(m); later(() => { if (!panel.disposed) panel.fire(msg); }); },
        setState: (x) => { P.state = copy(x); }, getState: () => P.state });
      win.HTMLElement.prototype.scrollIntoView = () => {};
    } });
    if (old) old.window.close();
    for (const m of waits.splice(0)) tell(dom, m);
  }

  const $$ = (sel) => { if (errors.length) throw errors[0]; return dom ? [...dom.window.document.querySelectorAll(sel)] : []; }, $ = (sel) => $$(sel)[0];
  const names = (sel, of) => $$(sel).map(of), event = (kind, type, x) => new dom.window[kind](type, { bubbles: true, cancelable: true, ...x }), fire = (e) => $('#input').dispatchEvent(e);
  const P = {
    $, $$, loads: 0, state: undefined,
    type(text) { $('#input').value = text; fire(event('Event', 'input')); },
    key: (key, x) => fire(event('KeyboardEvent', 'keydown', { key, ...x })),
    async paste(...pics) {
      const all = $$('#shots .shot').length + pics.length, items = pics.map((name) => ({ kind: 'file', type: 'image/png', getAsFile: () => new dom.window.File([name], name, { type: 'image/png' }) }));
      fire(Object.assign(event('Event', 'paste'), { clipboardData: { items } }));
      for (let i = 0; i < 400 && $$('#shots .shot').length < all; i++) await new Promise((r) => setTimeout(r));
    },
    press() { $('#strip button').click(); },
    box: () => [$('#input').value, names('#shots .shot img', (x) => x.alt), names('#chips .nm', (x) => x.textContent)],
    strip() { const s = $('#strip'), b = s && s.querySelector('button'); return !s || s.hidden ? null : [s.querySelector('.say').textContent, b.hidden ? '' : b.textContent || 'one with no name']; },
    lost: () => !!$('#lost') && !$('#lost').hidden,
    lines: () => names('.log .user', (x) => x.promptText), answers: () => names('.log .assistant p', (x) => x.textContent),
    late() { for (const [k, f] of clocks) { clocks.delete(k); f(); } },
    focus() { dom.window.dispatchEvent(event('Event', 'focus')); },
    async settled() { while (underway) await new Promise((r) => { setImmediate(r); }); $$('body'); },
  };
  Object.defineProperty(webview, 'html', { get: () => html, set(x) { html = x; loading = true; later(() => { if (loading) load(); }); } });
  webview.postMessage = (m) => { if (loading) waits.push(copy(m)); else if (dom) tell(dom, copy(m)); return postMessage(m); };
  panel.onDidDispose(() => { loading = false; if (dom) dom.window.close(); dom = null; });
  if (first) webview.html = first;
  return P;
}

module.exports = { shown };
