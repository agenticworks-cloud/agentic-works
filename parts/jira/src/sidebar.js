'use strict';
// The jay sidebar: a webview view, because the built-in tree can't bold or pulse a row (design 410, "The sidebar").
const vscode = require('vscode');
const crypto = require('crypto');
const { follow } = require('./chatIcon');

class Sidebar {
  /** `services`: the part's context's; optional. */
  constructor(extensionUri, services) {
    this.extensionUri = extensionUri;
    this.view = null;
    this.state = {};
    this.handlers = [];
    this.badge = 0;
    this.title = null;
    this.ready = false;
    this.focusPending = false;   // Jira: Sign In ran before the page was ready: its focus is sent once it is
    // the icon of the rows' button that opens a ticket's or page's Claude chat, and whether the Agents part, which opens
    // it, is there (chatIcon.js, note 224)
    this.chatIcon = follow(services, () => this.postChatIcon(), () => this.postChatIcon());
  }

  resolveWebviewView(view) {
    this.view = view;
    this.ready = false;   // until the page posts ready
    const media = vscode.Uri.joinPath(this.extensionUri, 'media');
    view.webview.options = { enableScripts: true, localResourceRoots: [media] };
    const nonce = crypto.randomBytes(16).toString('base64');
    const [css, rowCss, rowJs, js] = ['sidebar.css', 'rowChat.css', 'rowChat.js', 'sidebar.js'].map((f) => view.webview.asWebviewUri(vscode.Uri.joinPath(media, f)));
    const csp = view.webview.cspSource;
    view.webview.html = `<!doctype html><html><head><meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src ${csp}; script-src 'nonce-${nonce}'; img-src https: data:;">
<link rel="stylesheet" href="${css}"><link rel="stylesheet" href="${rowCss}"></head><body><script nonce="${nonce}" src="${rowJs}"></script><script nonce="${nonce}" src="${js}"></script></body></html>`;
    view.webview.onDidReceiveMessage((m) => {
      if (!m || typeof m !== 'object') return;
      if (m.type === 'ready') {
        this.ready = true; this.post();
        if (this.chatIcon.there()) this.postChatIcon();
        if (this.focusPending) { this.focusPending = false; view.webview.postMessage({ type: 'focusSignIn' }); }
      } else for (const fn of this.handlers) fn(m);
    });
    this.applyBadge();
    if (this.title !== null) view.title = this.title;
    this.post();
  }

  /** New state. Unset keys keep their last value. */
  update(next) {
    Object.assign(this.state, next);
    this.post();
  }

  post() {
    if (this.view) this.view.webview.postMessage(Object.assign({}, this.state, { type: 'state' }));
  }

  /** A one-off message to the page (not part of the state). */
  reply(m) { if (this.view) this.view.webview.postMessage(m); }

  /** Whether the rows have the button of their Claude chats, and its icon. */
  postChatIcon() { this.reply({ type: 'claudeChatIcon', on: this.chatIcon.there(), icon: this.chatIcon.icon() }); }
  /** What a click on that button has to say, once `text` has it, under its row; null for nothing. */
  async sayUnder(row, text) { const t = await text; if (t) this.reply({ type: 'claudeChatNote', row, text: t }); }

  dispose() { this.chatIcon.dispose(); }

  onMessage(fn) { this.handlers.push(fn); }

  setBadge(n) {
    this.badge = n;
    this.applyBadge();
  }

  applyBadge() {
    // 0 clears the badge as { value: 0 }: VS Code ignores an undefined badge on webview views
    if (this.view) this.view.badge = { value: this.badge || 0, tooltip: this.badge ? `${this.badge} new` : '' };
  }

  /** The view's title (the header above the page): Jira or Confluence, after the side shown. Kept until the view resolves. */
  setTitle(t) {
    this.title = t;
    if (this.view) this.view.title = t;
  }

  focusSearch() {
    if (!this.view) return;
    if (this.view.show) this.view.show(false);
    this.view.webview.postMessage({ type: 'focusSearch' });
  }

  /** Focuses the sign-in form's first empty field; before the page is up, once it says it is ready. */
  focusSignIn() {
    if (!this.view) { this.focusPending = true; return; }
    if (this.view.show) this.view.show(false);
    if (this.ready) this.view.webview.postMessage({ type: 'focusSignIn' });
    else this.focusPending = true;
  }
}

module.exports = { Sidebar };
