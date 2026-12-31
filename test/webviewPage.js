'use strict';
// For the tests: a webview as VS Code gives an extension one, and its page, whose scripts run in a window of their own.
const vm = require('node:vm');

/** VS Code's: `html` is an accessor of its class, and what its page posts goes to each listener. */
class Webview {
  constructor() {
    this.set = [];      // each page it was given, as VS Code got it
    this.heard = [];
    this.onDidReceiveMessage = (fn, self, subs) => {
      const f = (m) => fn.call(self, m), sub = { dispose: () => { this.heard = this.heard.filter((x) => x !== f); } };
      this.heard.push(f);
      if (subs) subs.push(sub);
      return sub;
    };
  }
  get html() { return this.set[this.set.length - 1] || ''; }
  set html(v) { this.set.push(v); }
  receive(m) { return this.heard.map((f) => f(m)); }
}

// a page as the parts make them: two scripts under one nonce, the first of which asks for VS Code's API
const PAGE = '<html><head><style nonce="abc"></style></head><body><script nonce="abc">const api = acquireVsCodeApi(); api.postMessage({ type: "ready" });</script>'
  + '<script nonce="abc">second()</script></body></html>';

/**
 * The page that `webview` was last given, opened: its scripts run in turn, in a window with what `more` has. VS Code's API
 * can be asked for once, and its messages go to the webview. A script that throws stops alone, as in a browser.
 * @returns { w, sent, fire(type) }: its window, what it posted, and an event of its window's
 */
function openPage(webview, more = {}) {
  const html = webview.set[webview.set.length - 1], sent = [], on = [];
  let taken = false;
  const w = {
    setTimeout, clearTimeout,
    addEventListener: (type, fn) => on.push([type, fn]),
    acquireVsCodeApi() {
      if (taken) throw new Error('An instance of the VS Code API has already been acquired');
      taken = true;
      return { postMessage: (given) => { const m = JSON.parse(JSON.stringify(given)); sent.push(m); webview.receive(m); } };
    },
    ...more,
  };
  w.window = w;
  vm.createContext(w);
  for (const [, script] of html.matchAll(/<script nonce="abc">([\s\S]*?)<\/script>/g)) {
    try { vm.runInContext(script, w); } catch (e) { (w.failed = w.failed || []).push(e.message); }
  }
  return { w, sent, fire: (type) => { for (const [t, fn] of on) if (t === type) fn({ type }); } };
}

module.exports = { Webview, PAGE, openPage };
