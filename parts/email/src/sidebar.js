'use strict';
// The Email sidebar: a webview view (media/list.js), driven by update(state) and answering through `handlers`.
const vscode = require('vscode');
const crypto = require('crypto');

class EmailSidebar {
  constructor(extensionUri, { faces = null, photosDir = null, faceRepaintMs, handlers = {} } = {}) {
    this.extensionUri = extensionUri;
    this.faces = faces; this.photosDir = photosDir; this.faceV = 0; this.faceTimer = null; this.faceRepaintMs = faceRepaintMs;
    this.handlers = handlers;
    this.view = null;
    this.state = {};
  }

  get visible() { return !!(this.view && this.view.visible); }

  resolveWebviewView(view) {
    this.view = view;
    const media = vscode.Uri.joinPath(this.extensionUri, 'media');
    view.webview.options = { enableScripts: true, localResourceRoots: this.photosDir ? [media, vscode.Uri.file(this.photosDir)] : [media] };
    const nonce = crypto.randomBytes(16).toString('base64');
    const css = view.webview.asWebviewUri(vscode.Uri.joinPath(media, 'list.css'));
    const js = view.webview.asWebviewUri(vscode.Uri.joinPath(media, 'list.js'));
    const csp = view.webview.cspSource;
    view.webview.html = `<!doctype html><html><head><meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src ${csp}; img-src ${csp} https: data:; script-src 'nonce-${nonce}';">
<link rel="stylesheet" href="${css}"></head><body><script nonce="${nonce}" src="${js}"></script></body></html>`;
    const h = this.handlers;
    const call = (name, ...a) => { if (typeof h[name] === 'function') h[name](...a); };
    view.webview.onDidReceiveMessage((m) => {
      if (!m) return;
      switch (m.type) {
        case 'ready': this.post(); break;
        case 'show': call('pick', m.key); break;
        case 'tab': call('tab', m.tab); break;
        case 'open': call('open', m.id); break;
        // ✓ on a row: the thread's id, and the id of the email its row showed, which Clear goes as far as (note 613)
        case 'clear': call('clear', m.id, typeof m.emailId === 'string' ? m.emailId : undefined); break;
        // Needs me on a Not for you row, and Clear all on its line (note 610): each thread's id and the id of the email
        // its row was shown for, as strings; Clear all's, 200 at most. One without them is dropped
        case 'needsMe': if (typeof m.id === 'string' && typeof m.emailId === 'string') call('needsMe', { id: m.id, emailId: m.emailId }); break;
        case 'clearAll': {
          const rows = (Array.isArray(m.rows) ? m.rows : []).filter((r) => r && typeof r.id === 'string' && typeof r.emailId === 'string')
            .slice(0, 200).map((r) => ({ id: r.id, emailId: r.emailId }));
          if (rows.length) call('clearAll', rows);
          break;
        }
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

  dispose() { if (this.faceTimer) { clearTimeout(this.faceTimer); this.faceTimer = null; } }

  post() {
    if (!this.view) return;
    const webview = this.view.webview;
    const withFaces = (list) => (this.faces && Array.isArray(list) ? list.map((r) => {
      if (!r.face) return r;
      const uri = vscode.Uri.file(this.faces.uriFor(r.face.key, r.face.name));
      return Object.assign({}, r, { faceSrc: String(webview.asWebviewUri(this.faceV ? uri.with({ query: `v=${this.faceV}` }) : uri)) });
    }) : list);
    const rows = withFaces(this.state.rows);
    // Needs you's rows, above the quick links, have faces too, and so do Not for you's (note 610)
    const n = this.state.needs;
    const needs = n && Array.isArray(n.rows) ? Object.assign({}, n, { rows: withFaces(n.rows) }, Array.isArray(n.folded) ? { folded: withFaces(n.folded) } : {}) : n;
    webview.postMessage(Object.assign({ type: 'state' }, this.state, rows === undefined ? {} : { rows }, needs === undefined ? {} : { needs }));
  }
}

module.exports = { EmailSidebar };
