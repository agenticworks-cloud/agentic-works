'use strict';
// The chirp sidebar: a webview view, because the built-in tree can't bold or animate a row (design 310, "The chirp sidebar").
const vscode = require('vscode');
const crypto = require('crypto');
const { follow } = require('./chatIcon');

// the page's buttons, and the commands they run
const ACTIONS = { signIn: 'chirp.viewSignIn', cancelSignIn: 'chirp.cancelSignIn', copyCode: 'chirp.copyCode', enableChannels: 'chirp.enableChannels', copyAdminLink: 'chirp.copyAdminLink',
  allowStatus: 'chirp.allowStatus', hideStatusOffer: 'chirp.hideStatusOffer' };
// the Today section's clicks (note 313): Allow calendar, a meeting row, its Join, Calendar ↗
const CALENDAR = new Set(['allowCalendar', 'openMeeting', 'joinMeeting', 'openCalendar', 'bell', 'openTimeOff', 'seeTimeOff']);
const isId = (id) => !!id && typeof id === 'string';
const isConversation = (ref) => !!ref && isId(ref.id) && (ref.kind === 'chat' || (ref.kind === 'channel' && isId(ref.teamId)));

class Sidebar {
  constructor(extensionUri, { meName = () => '', faces = null, photosDir = null, faceRepaintMs, services } = {}) {
    this.extensionUri = extensionUri;
    this.faces = faces; this.photosDir = photosDir; this.faceV = 0; this.faceTimer = null; this.faceRepaintMs = faceRepaintMs;
    this.meName = meName;
    this.view = null;
    this.state = { chats: [], teams: [], status: null, connections: false };
    this.openers = [];
    this.chatOpeners = [];
    this.clearers = [];
    this.markReadHandlers = [];
    this.morers = [];
    this.calendarHandlers = [];
    this.showers = [];
    this.companyAppHandlers = [];
    this.ready = false; this.formPending = false;
    // the icon of the rows' button that opens a conversation's Claude chat, and whether the Agents part, which opens it,
    // is there (chatIcon.js, note 224)
    this.chatIcon = follow(services, () => this.postChatIcon(), () => this.postChatIcon());
  }

  resolveWebviewView(view) {
    this.view = view;
    this.ready = false;
    const media = vscode.Uri.joinPath(this.extensionUri, 'media');
    view.webview.options = { enableScripts: true, localResourceRoots: this.photosDir ? [media, vscode.Uri.file(this.photosDir)] : [media] };
    const nonce = crypto.randomBytes(16).toString('base64');
    const css = view.webview.asWebviewUri(vscode.Uri.joinPath(media, 'sidebar.css'));
    const bell = view.webview.asWebviewUri(vscode.Uri.joinPath(media, 'bell.js'));
    const js = view.webview.asWebviewUri(vscode.Uri.joinPath(media, 'sidebar.js'));
    const dot = view.webview.asWebviewUri(vscode.Uri.joinPath(media, 'statusDot.css'));
    const [rowCss, rowJs] = ['rowChat.css', 'rowChat.js'].map((f) => view.webview.asWebviewUri(vscode.Uri.joinPath(media, f)));
    const csp = view.webview.cspSource;
    view.webview.html = `<!doctype html><html><head><meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src ${csp}; img-src ${csp} https: data:; script-src 'nonce-${nonce}';">
<link rel="stylesheet" href="${css}"><link rel="stylesheet" href="${dot}"><link rel="stylesheet" href="${rowCss}"></head><body><script nonce="${nonce}" src="${bell}"></script><script nonce="${nonce}" src="${rowJs}"></script><script nonce="${nonce}" src="${js}"></script></body></html>`;
    // the view coming into sight (its page loaded, or shown again): Today reads (note 313)
    if (view.onDidChangeVisibility) view.onDidChangeVisibility(() => { if (view.visible) for (const fn of this.showers) fn(); });
    view.webview.onDidReceiveMessage((m) => {
      if (m && m.type === 'ready') {
        this.ready = true;
        this.post();
        if (this.chatIcon.there()) this.postChatIcon();
        if (this.frontRef) this.view.webview.postMessage({ type: 'front', ref: this.frontRef });
        if (this.formPending) { this.formPending = false; this.view.webview.postMessage({ type: 'openAppForm' }); }
        for (const fn of this.showers) fn();
      }
      // the company-app form's Save and sign in: the two IDs as typed; the host checks them
      else if (m && m.type === 'useCompanyApp') for (const fn of this.companyAppHandlers) fn({ clientId: String(m.clientId == null ? '' : m.clientId), tenant: String(m.tenant == null ? '' : m.tenant) });
      // the signed-out page's link to the root's Connections page, at the Teams row
      else if (m && m.type === 'connections') vscode.commands.executeCommand('agenticWorks.connections', { row: 'teams' });
      else if (m && m.type === 'open' && m.ref) for (const fn of this.openers) fn(m.ref);
      // the button on a conversation's row that opens its Claude chat: `row` is the row's name in the page
      else if (m && m.type === 'claudeChat' && typeof m.row === 'string' && isConversation(m.ref)) for (const fn of this.chatOpeners) this.sayUnder(m.row, fn(m.ref, String(m.name || '')));
      // Clear on a Needs you row: its record's key, and the time of the message it was drawn for
      else if (m && m.type === 'clear' && typeof m.key === 'string' && typeof m.at === 'string') for (const fn of this.clearers) fn({ key: m.key, at: m.at });
      // the number on a chat's line: the chat's id, and the time of the newest message the number counts
      else if (m && m.type === 'markRead' && typeof m.id === 'string' && typeof m.at === 'string') for (const fn of this.markReadHandlers) fn({ id: m.id, at: m.at });
      // More chats… at the foot of Chats
      else if (m && m.type === 'moreChats') for (const fn of this.morers) fn();
      else if (m && CALENDAR.has(m.type)) for (const fn of this.calendarHandlers) fn({ type: m.type, id: m.id == null ? null : String(m.id), ...(m.type === 'bell' ? { does: m.does } : {}) });
      else if (m && m.type === 'findPeople') vscode.commands.executeCommand('chirp.findPeople', String(m.query || ''));
      else if (m && m.type === 'startChat') vscode.commands.executeCommand('chirp.startChat', String(m.userId || ''), String(m.name || ''));
      else if (m && Object.prototype.hasOwnProperty.call(ACTIONS, m.type)) vscode.commands.executeCommand(ACTIONS[m.type]);
    });
    this.post();
  }

  /** New rows or status. Unset keys keep their last value. */
  update(next) {
    Object.assign(this.state, next);
    this.post();
  }

  /** A photo arrived: the rows are drawn again, once for a burst of them, with a new query on every face. */
  facesChanged() {
    if (this.faceTimer) return;
    this.faceTimer = setTimeout(() => { this.faceTimer = null; this.faceV++; this.post(); }, this.faceRepaintMs === undefined ? 100 : this.faceRepaintMs);
  }

  /** What stops the pending photo re-post, and the chat button's icon being followed. */
  dispose() { this.chatIcon.dispose(); if (this.faceTimer) { clearTimeout(this.faceTimer); this.faceTimer = null; } }

  /** Whether the rows have the button of their Claude chats, and its icon. */
  postChatIcon() { if (this.ready) this.view.webview.postMessage({ type: 'claudeChatIcon', on: this.chatIcon.there(), icon: this.chatIcon.icon() }); }
  /** What a click on that button has to say, once `text` has it, under its row; null for nothing. */
  async sayUnder(row, text) { const t = await text; if (t) this.view.webview.postMessage({ type: 'claudeChatNote', row, text: t }); }

  post() {
    if (!this.view) return;
    const reduceMotion = vscode.workspace.getConfiguration('workbench').get('reduceMotion') === 'on';
    const webview = this.view.webview;
    // a row's face as the page can load it: the faces' file, its query changing when a photo arrives (same path, new bytes)
    const src = (key, name) => {
      const uri = vscode.Uri.file(this.faces.uriFor(key, name));
      return String(webview.asWebviewUri(this.faceV ? uri.with({ query: `v=${this.faceV}` }) : uri));
    };
    // a meeting chat shows the calendar, a group chat two of its others (note 330, *Group chats*)
    const withFace = (r) => {
      if (r.meeting) return Object.assign({}, r, { faceSrc: String(webview.asWebviewUri(vscode.Uri.joinPath(this.extensionUri, 'media', 'meeting.svg'))) });
      if (!this.faces) return r;
      if (r.face) return Object.assign({}, r, { faceSrc: src(r.face, r.name) });
      if (r.faces && r.faces.length) return Object.assign({}, r, { faceSrcs: r.faces.map((f) => src(f.id, f.name)) });
      return r;
    };
    const out = Object.assign({ type: 'state', reduceMotion, meName: this.meName() }, this.state, { chats: this.state.chats.map(withFace) });
    if (out.needs) out.needs = Object.assign({}, out.needs, { rows: out.needs.rows.map(withFace) });
    // no badge on this view: the Teams icon's is the hidden chirp.badge view's, as VS Code adds up a container's badges
    webview.postMessage(out);
  }

  onOpen(fn) { this.openers.push(fn); }
  /** The button of a conversation's Claude chat on its row: fn(ref, name) → the line to show under it, or null (a promise). */
  onOpenChat(fn) { this.chatOpeners.push(fn); }
  /** Clear on a Needs you row: fn({ key, at }), both strings. */
  onClear(fn) { this.clearers.push(fn); }
  /** The number on a chat's line: fn({ id, at }), both strings. */
  onMarkRead(fn) { this.markReadHandlers.push(fn); }
  onUseCompanyApp(fn) { this.companyAppHandlers.push(fn); }
  /** More chats…: fn(), for one more page of the chat list. */
  onMore(fn) { this.morers.push(fn); }
  /** A click in Today: fn({ type: 'allowCalendar' | 'openMeeting' | 'joinMeeting' | 'openCalendar' | 'bell' | 'openTimeOff' | 'seeTimeOff', id }),
   *  a bell's with `does` too: what he picked there (bell.js). */
  onCalendar(fn) { this.calendarHandlers.push(fn); }
  /** The view came into sight: its page said ready, or it was shown again. */
  onShown(fn) { this.showers.push(fn); }

  /** Whether the view is in sight. */
  visible() { return !!this.view && this.view.visible !== false; }

  /** Opens the company-app form, prefilled, and focuses it; a page not loaded yet gets it once it is. */
  openAppForm() {
    if (!this.ready) this.formPending = true;
    if (!this.view) return;
    if (this.view.show) this.view.show(false);
    this.view.webview.postMessage({ type: 'openAppForm' });
  }
  /** The form's outcome: { ok: true } closes it; { ok: false, errors: { clientId?, tenant?, save? } } shows why, inline. */
  appFormResult(r) { if (this.view) this.view.webview.postMessage(Object.assign({ type: 'appFormResult' }, r)); }

  /** The chirp tab in front: its row is highlighted. Kept, so a sidebar shown later gets it too. */
  front(ref) {
    this.frontRef = ref ? { kind: ref.kind, id: ref.id, teamId: ref.teamId } : null;
    if (this.view && this.frontRef) this.view.webview.postMessage({ type: 'front', ref: this.frontRef });
  }

  focusFilter() {
    if (this.view && this.view.show) this.view.show(false);
    if (this.view) this.view.webview.postMessage({ type: 'focusFilter' });
  }
}

module.exports = { Sidebar };
