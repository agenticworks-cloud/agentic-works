'use strict';
// Agentic Works' own lines in the pages of its parts' tabs and side bars (note 150). They run before a page's own scripts,
// and what they say comes to Agentic Works alone: a part may take a word it doesn't know for something he did in that tab.

const added = new WeakMap();   // by webview: the lines in its pages, by the type of what they say, as { run, heard }

/** In the page. It may ask for VS Code's API once, so what it asks for after this is this one's. */
function first(all) {
  const api = acquireVsCodeApi();
  window.acquireVsCodeApi = () => api;
  for (const [type, run] of all) try { run((value) => api.postMessage({ type, value })); } catch (_) { /* the page goes on */ }
}

/** The page with the lines before its first script, under that one's nonce; one that lets no script run, as it is. */
function withLines(html, lines) {
  const at = /<script\b[^>]*\bnonce="([^"]+)"/.exec(html);
  if (!at) return html;
  const all = [...lines].map(([type, { run }]) => `[${JSON.stringify(type)}, ${run}]`).join();
  return `${html.slice(0, at.index)}<script nonce="${at[1]}">(${first})([${all}]);</script>${html.slice(at.index)}`;
}

/**
 * Has each page that `webview` is given from now on run `run` first: a function as it stands in the source, called there
 * with `say(value)`. `heard(value)` gets what it says. `type` is the name of that among the page's messages.
 */
function addToPages(webview, type, run, heard) {
  let lines = added.get(webview);
  if (!lines) {
    const hears = webview.onDidReceiveMessage, proto = Object.getPrototypeOf(webview);
    let own = webview.html;
    lines = new Map();
    Object.defineProperty(webview, 'html', { get: () => own,
      set(html) { own = html; Reflect.set(proto, 'html', withLines(html, lines), webview); } });
    Object.defineProperty(webview, 'onDidReceiveMessage', {
      value: (fn, self, subs) => hears((m) => (lines.has(m?.type) ? undefined : fn.call(self, m)), undefined, subs) });
    hears((m) => { lines.get(m?.type)?.heard(m.value); });
    added.set(webview, lines);
  }
  lines.set(type, { run, heard });
}

module.exports = { addToPages };
