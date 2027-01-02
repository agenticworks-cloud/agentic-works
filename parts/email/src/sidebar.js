'use strict';
// The Email sidebar: a webview view (media/list.js), driven by update(state) and answering through `handlers`.
const vscode = require('vscode');
const crypto = require('crypto');
const { follow } = require('./chatIcon');

class EmailSidebar {
  constructor(extensionUri, { faces = null, photosDir = null, faceRepaintMs, handlers = {}, services } = {}) {
    this.extensionUri = extensionUri;
    this.faces = faces; this.photosDir = photosDir; this.faceV = 0; this.faceTimer = null; this.faceRepaintMs = faceRepaintMs;
    this.handlers = handlers;
    this.view = null;
    this.state = {};
    // the icon of the rows' button that opens a thread's Claude chat, and whether the Agents part, which opens it, is
    // there (chatIcon.js, note 224)
    this.chatIcon = follow(services, () => this.postChatIcon(), () => this.postChatIcon());
  }

  get visible() { return !!(this.view && this.view.visible); }

  resolveWebviewView(view) {
    this.view = view;
    const media = vscode.Uri.joinPath(this.extensionUri, 'media');
    view.webview.options = { enableScripts: true, localResourceRoots: this.photosDir ? [media, vscode.Uri.file(this.photosDir)] : [media] };
    const nonce = crypto.randomBytes(16).toString('base64');
    const [css, rowCss, rowJs, js] = ['list.css', 'rowChat.css', 'rowChat.js', 'list.js'].map((f) => view.webview.asWebviewUri(vscode.Uri.joinPath(media, f)));
    const csp = view.webview.cspSource;
    view.webview.html = `<!doctype html><html><head><meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src ${csp}; img-src ${csp} https: data:; script-src 'nonce-${nonce}';">
<link rel="stylesheet" href="${css}"><link rel="stylesheet" href="${rowCss}"></head><body><script nonce="${nonce}" src="${rowJs}"></script><script nonce="${nonce}" src="${js}"></script></body></html>`;
    const h = this.handlers;
    const call = (name, ...a) => (typeof h[name] === 'function' ? h[name](...a) : undefined);
    view.webview.onDidReceiveMessage((m) => {
      if (!m) return;
      switch (m.type) {
        case 'ready': this.post(); if (this.chatIcon.there()) this.postChatIcon(); break;
        case 'show': call('pick', m.key); break;
        case 'tab': call('tab', m.tab); break;
        case 'open': call('open', m.id); break;
        // the button on a row that opens its thread's Claude chat: `row` is the row's name in the page
        case 'claudeChat': if ([m.row, m.id, m.emailId].every((x) => x && typeof x === 'string')) this.sayUnder(m.row, call('openChat', m)); break;
        // ✓ on a row: the thread's id, and the id of the email its row showed, which Clear goes as far as (note 613)
        case 'clear': call('clear', m.id, typeof m.emailId === 'string' ? m.emailId : undefined); break;
        // Add rule on an Inbox row, with its email's id (note 611): one without it is dropped; OK on the rule's line
        case 'addRule': if (typeof m.emailId === 'string' && m.emailId) call('addRule', m.emailId); break;
        case 'closeRuleLine': call('closeRuleLine'); break;
        // Remove rule on a row's your rule (note 611), with the rule's key: another is dropped
        case 'removeRule': if (typeof m.key === 'string' && /^[0-9a-f]{40}$/.test(m.key)) call('removeRule', m.key); break;
        case 'more': call('more'); break;
        case 'search': call('search', m.words); break;
        case 'closeSearch': call('closeSearch'); break;
        case 'cmd': call('cmd', m.id); break;
        default: break;
      }
    });
    if (view.onDidChangeVisibility) view.onDidChangeVisibility(() => { if (view.visible) { this.post(); call('shown'); } });
    this.post();
    if (view.visible) call('shown');
  }

  /** New state; unset keys keep their last value. Held until the view is resolved. */
  update(next) {
    Object.assign(this.state, next);
    this.post();
  }

  /** A photo arrived: the rows are drawn again, once for a burst, with a new query on every face. */
  facesChanged() {
    if (this.faceTimer) return;
    this.faceTimer = setTimeout(() => { this.faceTimer = null; this.faceV++; this.post(); }, this.faceRepaintMs === undefined ? 100 : this.faceRepaintMs);
  }

  dispose() { this.chatIcon.dispose(); if (this.faceTimer) { clearTimeout(this.faceTimer); this.faceTimer = null; } }

  /** Whether the rows have the button of their Claude chats, and its icon. */
  postChatIcon() { if (this.view) this.view.webview.postMessage({ type: 'claudeChatIcon', on: this.chatIcon.there(), icon: this.chatIcon.icon() }); }
  /** What a click on that button has to say, once `text` has it, under its row; null for nothing. */
  async sayUnder(row, text) { const t = await text; if (t) this.view.webview.postMessage({ type: 'claudeChatNote', row, text: t }); }

  post() {
    if (!this.view) return;
    const webview = this.view.webview;
    const withFaces = (list) => (this.faces && Array.isArray(list) ? list.map((r) => {
      if (!r.face) return r;
      const uri = vscode.Uri.file(this.faces.uriFor(r.face.key, r.face.name));
      return Object.assign({}, r, { faceSrc: String(webview.asWebviewUri(this.faceV ? uri.with({ query: `v=${this.faceV}` }) : uri)) });
    }) : list);
    const rows = withFaces(this.state.rows);
    // Needs you's rows, above the quick links, have faces too
    const n = this.state.needs;
    const needs = n && Array.isArray(n.rows) ? Object.assign({}, n, { rows: withFaces(n.rows) }) : n;
    webview.postMessage(Object.assign({ type: 'state' }, this.state, rows === undefined ? {} : { rows }, needs === undefined ? {} : { needs }));
  }
}

module.exports = { EmailSidebar };
