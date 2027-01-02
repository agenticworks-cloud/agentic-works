'use strict';
// Conversation tabs: each open chat or channel as a webview panel, polled while open, mirrored to ~/.cache/agentic-works/copies/teams, and (chats
// only) marked read in Teams only while Sean can see it; and each message's More options: Reply with quote, Copy link,
// and Delete with Undo; and its images and files, shown in the tab, with Download and Open (design 310, "A chat tab", "A
// channel tab", "Read state", "More options on a message" and "Images and files"). How a tab opens, and comes back after a
// reload or a restart of the extensions, is itemTabs.js's.
const vscode = require('vscode');
const crypto = require('crypto');
const os = require('os');
const path = require('path');
const files = require('./files');
const { createPictureTabs } = require('./pictureTab');
const { textToHtml } = require('./html');
const model = require('./model');
const { createSender } = require('./sender');
const { keepShown } = require('./deletions');
const { quoteOf } = require('./quotes');
const openChat = require('./openChat');
const { createItemTabs } = require('./itemTabs');
const { NO_RULES, askJira, sameRules, openThroughJira, openKey } = require('./jiraLinks');
const { follow } = require('./chatIcon');

/** The page-side half of the Jira links, which the pages run (the host and the pages share one file); and of the icon. */
const LINKS_SOURCE = require('fs').readFileSync(path.join(__dirname, 'jiraLinks.js'), 'utf8');
const ICON_SOURCE = require('fs').readFileSync(path.join(__dirname, 'chatIcon.js'), 'utf8');

const OPEN_TAB_MS = 5000;
const REACTION_SETTLE_MS = 30000;   // how long a reaction change is kept over polled answers that don't have it yet
const CHAT_TRIES = 12;   // how many times a tab looks again for Perch's command after it first loads
const CHAT_PAGE = 50, CHANNEL_PAGE = 20;
const REPLIES_SHOWN = 2;   // the replies a post's card shows until he asks for the rest, as in media/conversation.js
const VIEW_TYPE = 'chirp.conversation';
/** VS Code's own viewers for what Open shows in the editor (files.opener), not an editor set for the type. */
const VIEWERS = { image: 'imagePreview.previewEditor', text: 'default' };
const REACTIONS = { like: '👍', heart: '❤️', laugh: '😆', surprised: '😮', sad: '😢', angry: '😡' };
/** One emoji, as Teams takes a reaction (with its variation selector or a skin tone). */
const EMOJI = /^\p{RGI_Emoji}$/v;
const TONES = ['', '\u{1F3FB}', '\u{1F3FC}', '\u{1F3FD}', '\u{1F3FE}', '\u{1F3FF}'];
const RECENT_MAX = 16;
const EMOJI_PREFS_KEY = 'chirp.emojiPrefs';
const NO_ANSWER = "Teams didn't answer. The next check will show whether it went through.";
const NO_CHANNEL_DELETE = "chirp can't delete channel messages with this login.";
const keyOf = (ref) => (ref.kind === 'channel' ? `channel:${ref.teamId}/${ref.id}` : `chat:${ref.id}`);
const real = (m) => m && (m.messageType || 'message') === 'message';
const fromMe = (m, meId) => !!(m.from && m.from.user && m.from.user.id === meId);
/** Whether a message has a Teams link that Copy link can copy. */
const hasLink = (m) => /^https:\/\//.test(m.webUrl || '');
/** For a reply the page names in a channel, the post it is under; '' for a chat message or a post. */
const postIdOf = (tab, replyTo) => (tab.ref.kind === 'channel' && typeof replyTo === 'string' ? replyTo : '');

/**
 * A Graph message as the page draws it; a channel post carries its replies, oldest first.
 * @param nameOf(id) a person's name, if chirp knows it: Graph gives reactions an id but no name
 * @param restoring the keys (post id + '/' + id) of messages an Undo is restoring
 * @param postId    for a reply, the post it is under
 * @param faceOf(id, name) the src of a person's photo, if the host has photos
 */
function viewMessage(m, meId, nameOf = () => null, restoring = new Set(), postId = '', faceOf = null) {
  const u = m.from && m.from.user;
  // reactions grouped by emoji, each with who reacted: "Like: Ben Carter, You and 1 more"
  const groups = new Map();
  for (const r of m.reactions || []) {
    const e = REACTIONS[r.reactionType] || r.reactionType;
    const g = groups.get(e) || { count: 0, label: r.displayName || '', people: [], unknown: 0, mine: false };
    g.count++;
    const who = r.user && r.user.user;
    if (who && who.id === meId) g.mine = true;
    const name = who && (who.id === meId ? 'You' : who.displayName || nameOf(who.id));
    if (name && !g.people.includes(name)) g.people.push(name); else if (!name) g.unknown++;
    groups.set(e, g);
  }
  const whoText = (g) => (g.label ? g.label + ': ' : '') + g.people.join(', ')
    + (g.unknown ? (g.people.length ? ` and ${g.unknown} more` : `${g.unknown} ${g.unknown === 1 ? 'person' : 'people'}`) : '');
  const gone = !!m.deletedDateTime;
  const v = {
    id: m.id,
    from: (u && u.displayName) || (m.from && m.from.application && m.from.application.displayName) || '',
    mine: !!(u && u.id === meId),
    fromId: (u && u.id) || '',
    time: m.createdDateTime,
    html: gone ? '' : m.body && m.body.contentType === 'text' ? textToHtml(m.body.content || '') : (m.body && m.body.content) || '',
    edited: !gone && !!m.lastEditedDateTime,
    subject: gone ? null : m.subject || null,
    reactions: gone ? [] : [...groups].map(([emoji, g]) => ({ emoji, count: g.count, who: whoText(g), mine: g.mine })),
    attachments: gone ? [] : files.fileAttachments(m),
    // the pasted images' links, in body order: the page asks for one by its index here, and the host fetches it
    images: gone || !m.body || m.body.contentType === 'text' ? [] : files.hostedImages(m.body.content),
    deleted: gone,
    restoring: gone && restoring.has(postId + '/' + m.id),
    quote: gone ? null : quoteOf(m),
    link: hasLink(m),
  };
  if (faceOf) {
    if (u && u.id) v.faceSrc = faceOf(u.id, u.displayName || '');
    if (v.quote && v.quote.fromId) v.quote.faceSrc = faceOf(v.quote.fromId, v.quote.from);
  }
  if (m.replies) v.replies = m.replies.map((r) => viewMessage(r, meId, nameOf, restoring, m.id, faceOf));
  return v;
}

/** The newest createdDateTime among messages (Teams' time), or null when there are none. */
const newestTime = (messages) => messages.reduce((a, m) => (m.createdDateTime && (!a || Date.parse(m.createdDateTime) > Date.parse(a)) ? m.createdDateTime : a), null);
/** Whether anything among them, an event too, came after `since` and isn't his. */
const newsSince = (messages, since, meId) => messages.some((m) => !fromMe(m, meId) && !(Date.parse(m.createdDateTime) <= Date.parse(since)));

/** What changes when a message is edited, deleted, or (for a post) gets a reply. */
const signature = (m) => [m.lastModifiedDateTime || m.lastEditedDateTime || '', m.deletedDateTime || '', ...(m.replies || []).map((r) => r.id + '@' + (r.lastModifiedDateTime || '') + '@' + (r.deletedDateTime || ''))].join('|');

class Conversations {
  /**
   * @param o.api, o.g          Graph endpoints and transport
   * @param o.me()              Sean's { id, displayName } (a promise: fetched once)
   * @param o.meId()            his id if known yet, else null
   * @param o.signedIn(), o.signedOut()  whether there is a sign-in to read with; whether he signed out himself
   * @param o.tenantId()        for markChatRead
   * @param o.getChat(id)       the chat as the last chat-list poll saw it, or undefined
   * @param o.getChannel(teamId, id)  { team, name } from the teams list, or undefined
   * @param o.onRead(chatId, iso)  a chat was marked read (the sidebar un-bolds it); iso: Teams' time of the newest message
   *                            the tab shows, or null when it shows none
   * @param o.onMarkRefused(chatId, upTo, error)  Teams refused to mark a chat read that he was in; upTo: Teams' time of the
   *                            newest entry the tab had of it as he was, an event too
   * @param o.markWaits(chatId, upTo)  he is in a chat, up to that entry: whether its refused mark is still to wait, as
   *                            Teams asked; it goes as far as this then
   * @param o.onSent(target, message)  a send worked, to the sender's target (Needs you takes the row out); optional
   * @param o.onOpened(key)     a conversation was opened (its mention clears)
   * @param o.onChannelShown(key, has)  a channel's tab is in front of him; has({ id, postId }): whether it shows that
   *                            message (its mention is then read); optional
   * @param o.tldrOf(key)       the conversation's TL;DR made ahead (note 630), by its tab's key, or null: Ask sends it
   *                            with the spec; optional
   * @param o.addPoller(run, everyMs)
   * @param o.saved             the open tabs, kept for a host that closes them (savedTabs.js); optional
   * @param o.prefs             a Memento for the emoji picker's recent emoji and skin tone (globalState); optional
   * @param o.services          the part's context's, for the icon of the button that opens a chat (chatIcon.js); optional
   * @param o.downloadsDir, o.tempDir  where Download and Open put files; ~/Downloads and the system's temp folder
   * @param o.sleep             for tests: the sender's waits
   */
  constructor(o) {
    Object.assign(this, o);
    this.files = files.createFiles({ g: this.g });
    this.pictures = createPictureTabs({ vscode, log: this.log });
    // the shared photos (extension.js makes the one): a photo arriving bumps the version, and the open tabs are posted
    // again once for a burst of them
    this.faceV = 0; this.faceTimer = null;
    this.offFaces = this.faces ? this.faces.onChanged(() => {
      this.faceV++;
      if (this.faceTimer) return;
      this.faceTimer = setTimeout(() => { this.faceTimer = null; this.repostFaces(); }, this.faceRepaintMs === undefined ? 100 : this.faceRepaintMs);
    }) : null;
    this.tabs = new Map();
    // The page kept which conversation it was, who he was, what he had typed, and what he had sent and had no answer to: not
    // shown after a Sign Out, nor to someone else signed in since (load, where who he is isn't known yet). The tab names
    // the kind, not the conversation, which the page's header does; its icon is the Activity Bar's two people, in each kind
    // of theme's colour (a tab's icon isn't recoloured for the theme)
    this.items = createItemTabs({
      vscode, viewType: VIEW_TYPE, kind: 'Teams', media: () => this.mediaDir(), roots: () => this.roots(), tabs: this.tabs, saved: this.saved,
      icon: () => ({ light: vscode.Uri.joinPath(this.mediaDir(), 'teams-tab-light.svg'), dark: vscode.Uri.joinPath(this.mediaDir(), 'teams-tab-dark.svg') }),
      attach: (panel, { data, me }, title) => this.attach(panel, data, title, me),
      itemIn: (state) => (state && state.ref ? { id: keyOf(state.ref), data: state.ref, me: state.me } : null),
      draftIn: ({ boxes = [], outs = [] }) => boxes.some((b) => b.text.trim() !== '') || outs.length > 0,
      stateOf: ({ data }) => ({ ref: data }),
      refused: ({ me }) => this.signedOut() || !!(me && this.meId() && me.id !== this.meId()),
      canRead: () => this.signedIn(),
    });
    this.front = null;   // the tab most recently in front
    this.linkRules = NO_RULES;   // the Jira part's: refreshLinkRules asks
    this.chatIcon = follow(this.services, (icon) => { for (const tab of this.tabs.values()) tab.panel.webview.postMessage({ type: 'chatIcon', icon }); });
  }

  /**
   * What stops the photo re-posts, and the pictures' tabs and the chat button's icon being followed; and a tab on its
   * way to a left one's place goes (note 320).
   */
  dispose() {
    this.items.callOff();
    this.pictures.dispose();
    this.chatIcon.dispose();
    if (this.offFaces) { const o = this.offFaces; this.offFaces = null; (o.dispose || o)(); }
    if (this.faceTimer) { clearTimeout(this.faceTimer); this.faceTimer = null; }
  }

  mediaDir() { return vscode.Uri.joinPath(this.extensionUri, 'media'); }

  /** The webview may read the media folder and, for the photos, the cache folder. */
  roots() { return this.faces && this.photosDir ? [this.mediaDir(), vscode.Uri.file(this.photosDir)] : [this.mediaDir()]; }

  /** A person's photo as the page can load it: the faces' file, its query changing when a photo arrives (same path). */
  faceSrcOf(tab, id, name) {
    const uri = vscode.Uri.file(this.faces.uriFor(id, name));
    return String(tab.panel.webview.asWebviewUri(this.faceV ? uri.with({ query: `v=${this.faceV}` }) : uri));
  }

  /** Every loaded tab's messages, again, with the new photo srcs (the page replaces each message by its id). */
  repostFaces() {
    const me = this.meId();
    for (const tab of this.tabs.values()) {
      if (!tab.loaded || !tab.messages.length) continue;
      tab.panel.webview.postMessage({ type: 'messages', messages: tab.messages.map((x) => this.view(tab, x, me)) });
    }
  }

  // the tabs themselves (itemTabs.js): opened by a click, brought back by VS Code after a reload, or by the part as it starts
  open(ref) {
    const key = keyOf(ref), had = this.tabs.has(key);
    const tab = this.items.open(key, this.named(ref));
    if (!had) Object.assign(tab, { picked: true, opening: !this.isFocused() }); else if (tab.loaded) this.onOpened(key);
    return tab;
  }
  restore(panel, state) { return this.items.restore(panel, state); }
  start() { this.items.start(); }

  /** The ref with the names it needs, so a tab restored after a reload has a title before the lists load. */
  named(ref) {
    if (ref.kind === 'channel') {
      const c = this.getChannel && this.getChannel(ref.teamId, ref.id);
      return c ? Object.assign({}, ref, { team: c.team, name: c.name }) : ref;
    }
    const chat = this.getChat(ref.id);
    return chat ? Object.assign({}, ref, { name: model.chatName(chat, this.meId()) }) : ref;
  }
  /** The conversation's own name, shown in the page's header (and used for the mirror file and Open-chat). */
  titleFor(ref) {
    const r = this.named(ref);
    if (r.kind === 'channel') return r.team && r.name ? `${r.team} › ${r.name}` : 'Teams channel';
    return r.name || 'Teams chat';
  }

  /** A panel becomes the conversation's tab, by its own title (`ref` with its names: named). `me`: who typed what its page,
   *  one that comes back, has kept. */
  attach(panel, ref, title, me) {
    const key = keyOf(ref);
    const tab = { id: key, key, ref, me, panel, title, messages: [], next: null, pendingRead: false, loaded: false, poller: null,
      // the page's messages, by its id for each: those being sent or looked for now, and of those not known to have gone
      // out, when the first try began, what the tab held then, and whether Microsoft refused every one so far
      sending: new Set(), attempts: new Map(),
      // Delete and Undo: by message key (see locate), the queue, Undos under way, holds over stale polls, copies from
      // before chirp's deletes and changes whose outcome is unknown; and whether Teams refused a delete in this channel
      deleting: new Map(), restoring: new Set(), deleteHolds: new Map(), beforeDelete: new Map(), unsure: new Set(), noDelete: false,
      // the page has typed text not sent, or a message that didn't go out: one-tab-per-kind keeps it open
      dirty: false,
      // wasActive: as last seen, to tell the user making the tab active from other view changes. picked: the user opened
      // it, or made it active before its first load finished, so that load is in front whatever focus the window reports.
      // typing: its page has the keyboard, by its own word. opening: he opened it in a window that VS Code said has no
      // focus, wrongly, as he clicked there, until its first try to load is over. upTo: a chat's newest entry as of its
      // last read, one the tab doesn't show too (an event, a deleted message)
      wasActive: !!panel.active, picked: false, typing: false, opening: false, upTo: null };
    this.tabs.set(key, tab);
    panel.webview.options = { enableScripts: true, localResourceRoots: this.roots() };
    panel.webview.html = this.html(panel.webview, title);
    panel.webview.onDidReceiveMessage((m) => this.receive(tab, m).catch((e) => this.log(e)));
    panel.onDidChangeViewState(() => {
      // VS Code makes a panel active only for the user's own move in this window: made active before it loaded, it is picked
      if (panel.active && !tab.wasActive && !tab.loaded) tab.picked = true;
      tab.wasActive = !!panel.active;
      if (!panel.visible) tab.typing = false;
      if (panel.active) this.toFront(tab);
      if (panel.active && tab.loaded) this.tellOpened(tab);
      if (panel.visible) { this.refreshLinkRules().catch((e) => this.log(e)); this.maybeMarkRead(tab).catch((e) => this.log(e)); }
    });
    panel.onDidDispose(() => {
      if (tab.poller) (tab.poller.remove || tab.poller.stop)();
      clearInterval(tab.chatTimer);
      this.tabs.delete(key);
      if (this.saved) this.saved.closed(key);
      if (this.front === tab) this.front = null;
      if (this.mirror.pathFor(tab.ref.id)) this.mirror.closed(tab.ref.id);
    });
    this.front = tab;
    return tab;
  }

  /** The conversation's page; `title`: its tab's own, under which it writes down what it holds. */
  html(webview, title) {
    const nonce = crypto.randomBytes(16).toString('base64');
    const its = (name) => webview.asWebviewUri(vscode.Uri.joinPath(this.mediaDir(), name));
    const csp = webview.cspSource;
    return `<!doctype html><html><head><meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src ${csp}; img-src ${csp} https: data:; script-src 'nonce-${nonce}';">
<link rel="stylesheet" href="${its('conversation.css')}"><link rel="stylesheet" href="${its('statusDot.css')}"></head><body ${this.items.attributes(title)}><script nonce="${nonce}">${LINKS_SOURCE}</script><script nonce="${nonce}">${ICON_SOURCE}</script><script nonce="${nonce}" src="${its('emoji-data.js')}"></script><script nonce="${nonce}" src="${its('keptPage.js')}"></script><script nonce="${nonce}" src="${its('pastedImage.js')}"></script><script nonce="${nonce}" src="${its('conversation.js')}"></script></body></html>`;
  }

  async receive(tab, m) {
    if (!m) return;
    if (m.type === 'dirty') return this.items.unsent(tab, !!m.on);
    if (m.type === 'typed') return this.items.typed(m.typed);
    if (m.type === 'ready') { tab.typing = false; this.items.typed(m.typed); return this.firstLoad(tab); }
    if (m.type === 'focus') { tab.typing = !!m.on; return tab.typing ? this.maybeMarkRead(tab) : undefined; }
    if (m.type === 'older') return this.older(tab);
    if (m.type === 'openChat') return this.openChat(tab);
    if (m.type === 'askMessage') return this.askMessage(tab, m);
    // An attachment's link clicked, which VS Code opens itself, as it does every link in the tab: a link is no longer the
    // host's to open, as openExternal asked first where VS Code didn't (2026-12-05). A SharePoint file opens in the
    // browser, or, for types SharePoint won't show (like .html), downloads without a word, so this says so. Its name, as
    // it would be on disk: a sender's name for it could hold a [link](command:…), which a notification runs.
    if (m.type === 'opening') {
      if (typeof m.attachment === 'string' && m.attachment) vscode.window.showInformationMessage(`chirp: opening ${files.safeName(m.attachment)} in your browser. SharePoint downloads files it can't show (like .html) instead; look in your Downloads.`);
      return;
    }
    if (m.type === 'send') return this.send(tab, m);
    if (m.type === 'look') return this.look(tab, m);
    if (m.type === 'react') return this.react(tab, m);
    if (m.type === 'delete' || m.type === 'undoDelete') return this.deleteOrUndo(tab, m);
    if (m.type === 'copyLink') return this.copyLink(tab, m);
    if (m.type === 'emojiPrefs') return this.saveEmojiPrefs(m);
    if (m.type === 'media') return this.media(tab, m);
    if (m.type === 'saveMedia') return this.saveMedia(tab, m);
    if (m.type === 'openTicket' || m.type === 'openPage') return this.openJiraLink(m);
  }

  /**
   * A ticket link, a page link or a ticket key the page took a click on: the Jira part's when it is, else the browser. A
   * link's address is used only when it is https; anything else is ignored (note 411). The browser is given the address
   * as a string, which VS Code opens as it is: a Uri's query it decodes and encodes again (note 320).
   */
  async openJiraLink(m) {
    if (m.type === 'openTicket' && m.url === undefined) return openKey(vscode, m.key);
    if (typeof m.url !== 'string' || !/^https:\/\//i.test(m.url)) return;
    return openThroughJira(vscode, m.url, (u) => vscode.env.openExternal(u));
  }

  /**
   * Ask the Jira part which links are its own (its site, whether it shows pages, its projects), and tell every tab when
   * that changes. Without the part the command is not found, which is no rules: the pages then take no link.
   */
  async refreshLinkRules() {
    const next = await askJira(vscode);
    if (sameRules(next, this.linkRules)) return;
    this.linkRules = next;
    for (const tab of this.tabs.values()) tab.panel.webview.postMessage({ type: 'linkRules', rules: next });
  }

  /**
   * The image or file the page names, from the message the tab holds: { kind: 'image', url } for the index-th pasted
   * image, { kind: 'file', url, name } for the index-th attached file; else null. The page sends only ids and indices, so
   * nothing is fetched that the message doesn't have.
   */
  mediaItem(tab, m) {
    if (!m || !Number.isInteger(m.index) || m.index < 0) return null;
    // a reply is named only in a channel: in a chat, locate would ignore replyTo and answer for another message
    if (m.replyTo !== undefined && (typeof m.replyTo !== 'string' || tab.ref.kind !== 'channel')) return null;
    const at = this.locate(tab, m.id, m.replyTo);
    if (!at || at.target.deletedDateTime) return null;
    const v = viewMessage(at.target, null);
    if (m.kind === 'image') { const url = v.images[m.index]; return url ? { kind: 'image', url } : null; }
    if (m.kind === 'file') { const f = v.attachments[m.index]; return f ? { kind: 'file', url: f.url, name: f.name } : null; }
    return null;
  }

  /** The page's ask for an image or a file's preview, once it scrolls into view; a failure answers failed, and the page
   * keeps its link or "[image]" (a 403 is the usual one: a sign-in without file access). */
  async media(tab, m) {
    const item = this.mediaItem(tab, m);
    if (!item) return;
    let r;
    try { r = await this.files.preview(item); }
    catch (e) { if (!e || ![401, 403, 404].includes(e.status)) this.log(e); r = { failed: true }; }
    if (!this.stillOpen(tab)) return;
    tab.panel.webview.postMessage(Object.assign({ type: 'media', id: m.id }, m.replyTo ? { replyTo: m.replyTo } : {}, { kind: m.kind, index: m.index }, r));
  }

  /**
   * Download: the file goes in ~/Downloads (made if missing) under a name not taken, and a note offers Show in folder.
   * Open: it goes in a new folder of its own under the temp folder, readable only by you, and opens: images and text in
   * VS Code's own image preview, over the other editor groups (pictureTab.js), and text editor, and a document on the
   * files module's list with the system's app for it. Open for any other file is refused before its content is fetched,
   * and says to use Download (the page offers no Open for it). Either way the content is written as it arrives, and a notification shows a name made safe as a file
   * name is (files.safeName).
   */
  async saveMedia(tab, m) {
    const item = this.mediaItem(tab, m);
    if (!item) return;
    const dir = m.open ? this.tempDir || os.tmpdir() : this.downloadsDir || path.join(os.homedir(), 'Downloads');
    let s;
    try { s = await this.files.save(item, dir, { open: !!m.open }); }
    catch (e) {
      if (e instanceof files.NotOpened) {
        vscode.window.showWarningMessage(`chirp: ${e.file} isn't opened from a chat, since the app for it could run it. Use Download to save it.`);
        return;
      }
      this.log(e);
      vscode.window.showErrorMessage(`chirp: couldn't get ${item.name ? files.safeName(item.name) : 'the image'}${e && e.status ? ` (${e.status})` : ''}.`);
      return;
    }
    const file = vscode.Uri.file(s.path);
    if (m.open) {
      try {
        if (s.opener === 'image') await this.pictures.open(file, VIEWERS.image, tab.panel);
        else if (VIEWERS[s.opener]) await vscode.commands.executeCommand('vscode.openWith', file, VIEWERS[s.opener]);
        else if (s.opener === 'app') await vscode.env.openExternal(file);
      } catch (e) {
        this.log(e);
        vscode.window.showErrorMessage(`chirp: couldn't open ${path.basename(s.path)}.`);
      }
      return;
    }
    const pick = await vscode.window.showInformationMessage(`Saved ${path.basename(s.path)} to Downloads`, 'Show in folder');
    if (pick === 'Show in folder') await vscode.commands.executeCommand('revealFileInOS', file);
  }

  /** Whether Perch can open this conversation's chat; once it can, it stays so. */
  async checkChat(tab) {
    if (!tab.chat) tab.chat = await openChat.canOpen(vscode);
    return tab.chat;
  }

  /** Perch may start after this tab: look again every few seconds (a dozen times), and tell the page when it is there. */
  watchChat(tab) {
    if (tab.chat || tab.chatTimer || !this.tabs.has(tab.key) || (tab.chatTries || 0) >= CHAT_TRIES) return;
    const stop = () => { clearInterval(tab.chatTimer); tab.chatTimer = null; };
    tab.chatTimer = setInterval(async () => {
      tab.chatTries = (tab.chatTries || 0) + 1;   // kept on the tab: a reload of the tab does not start a fresh dozen
      if (!this.tabs.has(tab.key)) { stop(); return; }
      if (await this.checkChat(tab)) {
        stop();
        try { tab.panel.webview.postMessage({ type: 'chat', chat: true }); } catch (e) { this.log(e); }
      } else if (tab.chatTries >= CHAT_TRIES) stop();
    }, this.chatEveryMs || 5000);
    if (tab.chatTimer.unref) tab.chatTimer.unref();
  }

  /** The conversation's TL;DR (note 630) for Ask, asked at the click: none when it has none or the TL;DRs are off. */
  tldrFor(tab) { return this.tldrOf ? this.tldrOf(tab.key) : null; }

  /** What opens the conversation's chat (openChat.js). `tab`: its tab, or what there is of one without it, { ref, key }. */
  async chatSpec(tab) {
    const me = await this.me();
    return openChat.conversationSpec(tab.ref, this.conv(tab), tab.ref.kind === 'chat' ? this.getChat(tab.ref.id) : undefined, me.id, { hide: this.hide, tldr: this.tldrFor(tab) });
  }

  /** Opens the conversation's chat, and says under the footer where it is when it is not here. */
  async openChat(tab) {
    const note = await openChat.open(vscode, await this.chatSpec(tab));
    if (note && this.tabs.has(tab.key)) tab.panel.webview.postMessage({ type: 'chatNote', text: note });
  }

  /**
   * The same from a row of the side bar, with no tab opened (note 224, "From a row of a side bar"): the line to show under
   * the row, or null. `name`: the row's, for a conversation that isn't in the lists.
   */
  async openChatOf(ref, name) { return openChat.open(vscode, await this.chatSpec({ ref: Object.assign({}, ref, { name }), key: keyOf(ref) })); }

  /**
   * A message's Ask: the conversation's chat, opened as the footer's Ask opens it, with a line naming the message in its
   * box, not sent. A chat that can't take the line (open in another window, or an Agents part from before `fill`): the
   * line goes on the clipboard, and a word under the message says so, and where the chat is.
   * @param m { id, replyTo?: the post a reply is under, in a channel }
   */
  async askMessage(tab, m) {
    if (typeof m.id !== 'string') return;
    // a reply is named only in a channel: in a chat, locate would ignore replyTo and answer for another message
    if (m.replyTo !== undefined && (typeof m.replyTo !== 'string' || tab.ref.kind !== 'channel')) return;
    const at = this.locate(tab, m.id, m.replyTo);
    if (!at || at.target.deletedDateTime) return;
    const me = await this.me();
    const fill = openChat.messageLine(tab.ref.kind, at.target, { meId: me.id, post: at.target === at.post ? undefined : at.post });
    const r = await openChat.ask(vscode, Object.assign(await this.chatSpec(tab), { fill }));
    if (r.filled) return;
    await vscode.env.clipboard.writeText(fill);
    if (this.tabs.has(tab.key)) tab.panel.webview.postMessage({ type: 'notice', id: m.id, text: [r.note, 'The line about this message is on the clipboard.'].filter(Boolean).join(' ') });
  }

  /** The picker's recent emoji and skin tone, the same in every tab (globalState). */
  emojiPrefs() {
    const v = (this.prefs && this.prefs.get(EMOJI_PREFS_KEY)) || {};
    return { recent: Array.isArray(v.recent) ? v.recent.filter((e) => typeof e === 'string' && EMOJI.test(e)).slice(0, RECENT_MAX) : [], tone: TONES.includes(v.tone) ? v.tone : '' };
  }
  saveEmojiPrefs(m) {
    if (!this.prefs || !Array.isArray(m.recent) || !TONES.includes(m.tone)) return;
    const recent = m.recent.filter((e) => typeof e === 'string' && e.length <= 32 && EMOJI.test(e)).slice(0, RECENT_MAX);
    return this.prefs.update(EMOJI_PREFS_KEY, { recent, tone: m.tone });
  }

  conv(tab) {
    const r = tab.ref = this.named(tab.ref);
    if (r.kind === 'channel') return { kind: 'channel', id: r.id, teamId: r.teamId, team: r.team || '', name: r.name || '' };
    const chat = this.getChat(r.id);
    return { kind: 'chat', id: r.id, name: r.name || this.titleFor(tab.ref), members: chat ? (chat.members || []).map((x) => x.displayName).filter(Boolean) : [] };
  }

  /** A page of the newest messages (or channel posts), oldest first, and the link to older ones. Deleted ones are kept,
   * marked; keepShown decides which of them the tab holds. `all`: a chat's with its events, which no tab shows. */
  async fetchPage(tab, next) {
    if (tab.ref.kind === 'channel') {
      const { posts, next: n } = await this.api.channelMessages(this.g, tab.ref.teamId, tab.ref.id, next ? { next } : { top: CHANNEL_PAGE });
      return { items: posts.filter(real).map((p) => Object.assign({}, p, { replies: p.replies || [] })).reverse(), next: n };
    }
    const { messages, next: n } = await this.api.chatMessages(this.g, tab.ref.id, next ? { next } : { top: CHAT_PAGE });
    return { items: messages.filter(real).reverse(), next: n, all: messages };
  }

  /** The first load; if it fails, the tab says so and its poller keeps trying. */
  async firstLoad(tab) {
    tab.panel.webview.postMessage({ type: 'linkRules', rules: this.linkRules });
    const icon = this.chatIcon.icon(); if (icon) tab.panel.webview.postMessage({ type: 'chatIcon', icon });   // with none, the page has its words
    try { await this.load(tab); }
    catch (e) {
      this.log(e);
      tab.panel.webview.postMessage({ type: 'error', text: "Couldn't load this conversation. Retrying." });
      this.startPolling(tab);
    } finally { tab.opening = false; }
  }

  /** The tab's poller, but for one closed meanwhile, also where its conversation is open again in another. */
  startPolling(tab) {
    if (tab.poller || this.tabs.get(tab.key) !== tab) return;
    tab.poller = this.addPoller(() => this.poll(tab.key), OPEN_TAB_MS); tab.poller.start();
  }

  async load(tab) {
    const me = await this.me();
    if (tab.me && tab.me.id !== me.id) return tab.panel.dispose();   // someone else's words, who it is known only now
    const { items, next, all } = await this.fetchPage(tab);
    tab.messages = items.map((x) => keepShown(x)).filter(Boolean);
    tab.next = next;
    const conv = this.conv(tab);
    const chat = await this.checkChat(tab);
    tab.header = this.headerOf(tab, conv, me.id);
    tab.panel.webview.postMessage({ type: 'init', ref: tab.ref, title: this.titleFor(tab.ref), members: conv.members || [], kind: conv.kind, me: { id: me.id }, canSend: this.canSend(tab), chat, people: this.people(tab, me.id), emoji: this.emojiPrefs(), status: this.statusFor(tab) });
    tab.panel.webview.postMessage({ type: 'messages', reset: true, more: !!next, messages: tab.messages.map((x) => this.view(tab, x, me.id)) });
    if (!this.tabs.has(tab.key)) return;   // closed meanwhile (signing out): nothing is written
    const file = this.mirror.write(conv, tab.messages);
    const picked = tab.picked; tab.picked = false;   // the user's pick is spent by the first load that completes
    if (this.front === tab || tab.panel.active) {
      this.front = tab;
      // current.teams only for the active tab, with the window focused or the conversation picked: a tab restored behind
      // another, or in a window that reports no focus, isn't brought to the front by its load (note 250)
      if (tab.panel.active && (picked || this.isFocused())) this.mirror.setCurrent(file);
      if (this.onFront) this.onFront(tab.ref);
    }
    // one brought back beside the tab he is in keeps its @, as it stays unread, until he goes to it
    if (tab.panel.active || picked) this.tellOpened(tab);
    if (tab.ref.kind === 'chat') {
      // by the chat list, or by what has come that the list doesn't know of yet
      const chat = this.getChat(tab.ref.id);
      tab.pendingRead = !chat || model.isUnread(chat, me.id) || newsSince(all, model.readTime(chat), me.id);
      tab.upTo = newestTime(all);
    }
    tab.loaded = true;
    this.watchChat(tab);
    await this.maybeMarkRead(tab, picked).catch((e) => this.log(e));
    this.startPolling(tab);
  }

  /** A message as the page draws it: the only place views are made. */
  view(tab, m, meId) { return viewMessage(m, meId, this.namer(tab), tab.restoring, '', this.faces ? (id, name) => this.faceSrcOf(tab, id, name) : null); }

  /** A channel tab turns read-only for good once Teams refuses a post there (403). */
  canSend(tab) { return !tab.readOnly; }

  /** Names for the ids Graph gives reactions: the chat's members, and everyone who wrote in what's loaded. */
  namer(tab) {
    const names = new Map();
    const chat = tab.ref.kind === 'chat' && this.getChat(tab.ref.id);
    for (const mem of (chat && chat.members) || []) if (mem.userId && mem.displayName) names.set(mem.userId, mem.displayName);
    const add = (m) => { const u = m && m.from && m.from.user; if (u && u.id && u.displayName && !names.has(u.id)) names.set(u.id, u.displayName); };
    for (const m of tab.messages) { add(m); for (const r of m.replies || []) add(r); }
    return (id) => names.get(id) || null;
  }

  /** The people a chat's message box offers after @: its members other than Sean, by name. Channels: none yet. */
  people(tab, meId) {
    if (tab.ref.kind !== 'chat') return [];
    const chat = this.getChat(tab.ref.id);
    return ((chat && chat.members) || []).filter((m) => m.userId && m.userId !== meId && m.displayName)
      .map((m) => ({ id: m.userId, name: m.displayName })).sort((a, b) => a.name.localeCompare(b.name));
  }

  /** What the tab's header shows; compared on each poll, so someone added to the chat or a renamed chat shows up. */
  headerOf(tab, conv, meId) {
    return JSON.stringify({ title: this.titleFor(tab.ref), members: conv.members || [], people: this.people(tab, meId), status: this.statusFor(tab) });
  }
  /** The other person's status, in a chat of two (note 331): { kind, text }, or null. */
  statusFor(tab) { const id = this.personOf(tab); return id ? this.statusOf(id) : null; }
  personOf(tab) { return tab.ref.kind === 'chat' && this.personIn ? this.personIn(tab.ref.id) : null; }
  /** Somebody's status changed: the open tabs' headers follow at once, not at their next poll. */
  statusChanged() { const meId = this.meId(); for (const tab of this.tabs.values()) if (tab.loaded) this.refreshHeader(tab, meId); }
  /** Whether a chat is open here that shows a person's status. */
  showsPerson() { return [...this.tabs.values()].some((tab) => tab.panel.visible && !!this.personOf(tab)); }
  refreshHeader(tab, meId) {
    const conv = this.conv(tab);
    const h = this.headerOf(tab, conv, meId);
    if (h === tab.header) return;
    tab.header = h;
    tab.panel.webview.postMessage(Object.assign({ type: 'header' }, JSON.parse(h)));
  }

  /** New, edited and (for posts) newly replied-to messages since the last poll; then the held ones it didn't bring. */
  async poll(key) {
    const tab = this.tabs.get(key);
    if (!tab) return;
    if (!tab.loaded) return this.load(tab);
    const me = await this.me();
    this.refreshHeader(tab, me.id);
    const { items, all } = await this.fetchPage(tab);
    const known = new Map(tab.messages.map((x, i) => [x.id, i]));
    const changed = [], fresh = [];
    for (const item of items) {
      const held = known.has(item.id) ? tab.messages[known.get(item.id)] : undefined;
      const kept = keepShown(item, held);
      if (!kept) continue;
      const m = this.keepMyDeletes(tab, this.keepMyReactions(tab, kept, me.id));
      if (!held) { fresh.push(m); continue; }
      const i = known.get(m.id);
      // sent again when it changed, and when a delete or Undo of it had an unknown outcome: the page gets Teams' copy
      if (signature(m) !== signature(held) || this.isUnsure(tab, m)) { tab.messages[i] = m; changed.push(m); }
    }
    if (!this.tabs.has(tab.key)) return;   // closed meanwhile
    if (fresh.length || changed.length) {
      tab.messages = tab.messages.concat(fresh);
      for (const x of changed.concat(fresh)) this.settleMarks(tab, x);
      tab.panel.webview.postMessage({ type: 'messages', messages: changed.concat(fresh).map((x) => this.view(tab, x, me.id)) });
      this.mirror.write(this.conv(tab), tab.messages);
      if (tab.ref.kind === 'channel') await this.maybeMarkRead(tab);
    }
    if (tab.ref.kind === 'chat') {
      // an event is none of the tab's messages, and makes the chat unread all the same
      const news = newsSince(all, tab.upTo, me.id);
      tab.upTo = newestTime(all);
      if (news) { tab.pendingRead = true; await this.maybeMarkRead(tab).catch((e) => this.log(e)); }
    }
    await this.settleUnbrought(tab, items, me.id);
  }

  async older(tab) {
    if (!tab.next) { tab.panel.webview.postMessage({ type: 'older', more: false, messages: [] }); return; }
    const me = await this.me();
    const { items, next } = await this.fetchPage(tab, tab.next);
    const have = new Set(tab.messages.map((x) => x.id));
    const add = items.filter((x) => !have.has(x.id)).map((x) => keepShown(x)).filter(Boolean);
    tab.messages = add.concat(tab.messages);
    tab.next = next;
    tab.panel.webview.postMessage({ type: 'older', more: !!next, messages: add.map((x) => this.view(tab, x, me.id)) });
    this.mirror.write(this.conv(tab), tab.messages);
  }

  /** Where a message from the tab's boxes goes: in a channel, `to` names the post it is a reply to, if it is one. */
  targetOf(tab, to) {
    const { kind, id, teamId } = tab.ref;
    if (kind === 'chat') return { kind: 'chat', chatId: id };
    return to && to.postId ? { kind: 'reply', teamId, channelId: id, postId: String(to.postId) } : { kind: 'post', teamId, channelId: id };
  }
  /** The ids of the messages the tab holds where that is: the chat's, the channel's posts, or the post's replies. */
  heldAt(tab, { kind, postId }) {
    const { replies = [] } = (kind === 'reply' && tab.messages.find((x) => x.id === postId)) || {};
    return (kind === 'reply' ? replies : tab.messages).map((x) => x.id);
  }

  /** What sends his messages, or looks for them, and deletes and restores them. */
  senderFor(me) { return createSender({ api: this.api, g: this.g, meId: me.id, tenantId: this.tenantId(), sleep: this.sleep }); }

  /**
   * The message a quote names: one of the chat's, or the post a reply is under, or one of its replies. The tab's own copy;
   * or Teams', of one the tab hasn't loaded: a page that comes back after a reload has the quote it had, and the tab the
   * newest messages alone. null when it is deleted, or isn't one he can quote there; `noAnswer` when Teams doesn't say.
   */
  async quoted(tab, target, id, noAnswer) {
    if (typeof id !== 'string' || !id || target.kind === 'post') return null;
    const replyTo = target.kind === 'reply' && target.postId !== id ? target.postId : undefined;
    const held = this.locate(tab, id, replyTo);
    const m = held ? held.target : await this.fetchAgain(target.kind === 'chat' ? { ...target, id } : { ...target, kind: 'channel', id, postId: replyTo }, null, noAnswer);
    return m && !m.deletedDateTime ? m : null;
  }

  /** Sends what Sean typed, with the images he pasted (sentImages.js); the page shows it pending until this answers. */
  async send(tab, m) {
    if (!this.canSend(tab)) return;
    const text = String(m.text || '');
    if (!text.trim() && !(m.images || []).length) return;
    tab.sending.add(m.pendingId);
    try { await this.sendNow(tab, m, text); } finally { tab.sending.delete(m.pendingId); }
  }

  async sendNow(tab, m, text) {
    const me = await this.me();
    const target = this.targetOf(tab, m.target);
    let quote;
    if (m.quoteId != null) {
      const noAnswer = {};
      quote = await this.quoted(tab, target, m.quoteId, noAnswer);
      if (!quote || quote === noAnswer) {
        tab.panel.webview.postMessage({ type: 'failed', pendingId: m.pendingId, error: quote ? "Not sent: couldn't read the quoted message." : 'Not sent: the quoted message is gone.', retryable: !!quote });
        return;
      }
    }
    // a Retry carries when the first attempt began, by Teams' own time, so the sender looks for that attempt before
    // posting again, and whether Microsoft refused every one so far. What the tab holds as the first begins can't be that
    // attempt, the same words or not; what it holds later can
    const tried = tab.attempts.get(m.pendingId) || null, began = this.g.now(), held = tried ? tried.held : this.heldAt(tab, target);
    const picks = Array.isArray(m.mentions) ? m.mentions.filter((x) => x && typeof x.name === 'string' && typeof x.userId === 'string') : [];
    const r = await this.senderFor(me).send(target, text, Object.assign({}, tried, { held }, picks.length ? { mentions: picks } : {}, quote ? { quote } : {}, { images: m.images }));
    if (r.ok) { this.wentOut(tab, m.pendingId, target, r.message || {}, me.id); return; }
    tab.attempts.set(m.pendingId, { since: tried ? tried.since : began, held, refused: r.refused });
    if (r.forbidden && tab.ref.kind === 'channel') tab.readOnly = true;
    tab.panel.webview.postMessage({ type: 'failed', pendingId: m.pendingId, error: r.forbidden && tab.ref.kind === 'channel' ? 'Teams refused posting here (403).' : r.error, retryable: !(r.forbidden && tab.ref.kind === 'channel') && r.retryable, forbidden: r.forbidden });
  }

  /**
   * A message he had sent, from a page that went before it had the answer: a reload, or a restart of the extensions. It is
   * looked for in Teams, and never posted here: when it isn't there, that takes his Retry. One this host is still sending
   * (the tab moved to a window of its own, where its page loads again) has its own answer coming.
   * @param m { pendingId, text, ago: how long ago he sent it, in ms, images?: of each its size alone, target?: as a send's }
   */
  async look(tab, m) {
    if (tab.sending.has(m.pendingId)) return;
    if (!tab.attempts.has(m.pendingId)) tab.attempts.set(m.pendingId, { since: this.g.now() - m.ago });
    tab.sending.add(m.pendingId);
    try {
      const me = await this.me(), target = this.targetOf(tab, m.target), { since, held } = tab.attempts.get(m.pendingId);
      const r = await this.senderFor(me).look(target, String(m.text), since, m.images, held);
      if (!this.stillOpen(tab)) return;
      if (r.ok) this.wentOut(tab, m.pendingId, target, r.message, me.id);
      else tab.panel.webview.postMessage({ type: 'failed', pendingId: m.pendingId, error: r.error, retryable: this.canSend(tab) && r.retryable });
    } finally { tab.sending.delete(m.pendingId); }
  }

  /** A message he sent is in Teams: the tab holds it, its page shows it in place of the pending one, the files follow, and
   *  Needs you hears of it. */
  wentOut(tab, pendingId, target, msg, meId) {
    tab.attempts.delete(pendingId);
    if (target.kind === 'reply') {
      const i = tab.messages.findIndex((x) => x.id === target.postId);
      if (i >= 0 && !tab.messages[i].replies.some((x) => x.id === msg.id)) tab.messages[i] = Object.assign({}, tab.messages[i], { replies: tab.messages[i].replies.concat([msg]) });
    } else if (msg.id && !tab.messages.some((x) => x.id === msg.id)) tab.messages.push(tab.ref.kind === 'channel' ? Object.assign({}, msg, { replies: [] }) : msg);
    tab.panel.webview.postMessage({ type: 'sent', pendingId, message: this.view(tab, msg, meId) });
    this.mirror.write(this.conv(tab), tab.messages);
    // only once the tab shows it sent: a throw from Needs you would make a delivered message look unsent, and Retry
    // would post it again
    if (this.onSent) { try { this.onSent(target, msg); } catch (e) { this.log(e); } }
  }

  /**
   * The message the page names, as the tab holds it: a chat message, a post, or (in a channel, with `replyTo`) a reply
   * under its post. Its key, for queues, holds and marks, is that post's id ('' otherwise), '/' and its own id.
   * @returns { post, target, key }: `target` is the message, `post` the tab's message it is in; or null
   */
  locate(tab, id, replyTo) {
    const postId = postIdOf(tab, replyTo);
    const post = typeof id === 'string' && tab.messages.find((x) => x.id === (postId || id));
    const target = post && (postId ? (post.replies || []).find((x) => x.id === id) : post);
    return target ? { post, target, key: postId + '/' + id } : null;
  }

  /**
   * Sets or removes Sean's reaction on a message, a post or a reply, then sends the page the message as it now is: the
   * page shows the change at once and puts this answer in its place, so a refusal puts it back. One at a time per message.
   * @param m { id, replyTo?: the post a reply is under, emoji, on }
   */
  react(tab, m) {
    if (!m || typeof m.id !== 'string' || typeof m.emoji !== 'string' || m.emoji.length > 32) return;
    tab.reacting = tab.reacting || new Map();
    const key = (m.replyTo || '') + '/' + m.id;
    const run = (tab.reacting.get(key) || Promise.resolve()).then(() => this.reactNow(tab, m)).catch((e) => this.log(e));
    tab.reacting.set(key, run);
    return run;
  }

  async reactNow(tab, m) {
    const at = this.locate(tab, m.id, m.replyTo);
    if (!at) return;
    const { post, target, key } = at;
    const replyTo = target === post ? null : post.id;
    const me = await this.me();
    const emojiOf = (r) => REACTIONS[r.reactionType] || r.reactionType;
    const mineOf = (r) => r.user && r.user.user && r.user.user.id === me.id;
    const same = (r) => mineOf(r) && emojiOf(r) === m.emoji;   // mine, with this emoji
    const on = !!m.on;
    // what Teams is told: a new reaction must be one emoji; removing one of mine uses the name Teams gave it ('like', say)
    const old = (target.reactions || []).find(same);
    if (on ? (old || !EMOJI.test(m.emoji)) : !old) return;
    const reactionType = on ? m.emoji : old.reactionType;
    const ref = tab.ref.kind === 'chat' ? { kind: 'chat', chatId: tab.ref.id, id: m.id }
      : { kind: 'channel', teamId: tab.ref.teamId, channelId: tab.ref.id, id: m.id, postId: replyTo || undefined };
    const send = (message) => tab.panel.webview.postMessage({ type: 'messages', messages: [this.view(tab, message, me.id)] });
    let failed = false, why;
    try { await this.api.react(this.g, ref, reactionType, on); } catch (e) { failed = true; why = e; }
    // the message as the tab holds it now: a Delete's answer or a poll may have replaced it while Teams answered
    const now = this.stillOpen(tab) && this.locate(tab, m.id, m.replyTo);
    if (!now) return;   // closed meanwhile, or no longer held: nothing is sent or written
    if (failed) {
      send(now.post);   // first: it redraws the message, which the note then goes on
      tab.panel.webview.postMessage({ type: 'reactFailed', id: m.id, error: why && why.status === 403 ? 'Teams refused the reaction (403).' : String((why && why.message) || why) });
      return;
    }
    const held = now.target.reactions || [];
    const reactions = !on ? held.filter((r) => !same(r)) : held.some(same) ? held : held.concat([{ reactionType, user: { user: { id: me.id } } }]);
    const next = this.replaceHeld(tab, now, Object.assign({}, now.target, { reactions }));
    // Graph can answer with the message as it was for a few seconds after; keep this change over those answers
    tab.myReactions = tab.myReactions || new Map();
    const mine = tab.myReactions.get(key) || new Map();
    mine.set(m.emoji, { on, reactionType, until: Date.now() + REACTION_SETTLE_MS });
    tab.myReactions.set(key, mine);
    send(next);
    this.mirror.write(this.conv(tab), tab.messages);
  }

  /**
   * A polled message with Sean's recent reaction changes put back over it while Graph catches up: a removed one stays
   * removed and a set one stays set; everyone else's reactions are as Graph says. A change is forgotten once Graph agrees
   * or after REACTION_SETTLE_MS.
   */
  keepMyReactions(tab, m, meId) {
    if (!tab.myReactions || !tab.myReactions.size) return m;
    const now = Date.now();
    const emojiOf = (r) => REACTIONS[r.reactionType] || r.reactionType;
    const mineOf = (r) => r.user && r.user.user && r.user.user.id === meId;
    const fix = (target, key) => {
      const mine = tab.myReactions.get(key);
      if (!mine || !target) return target;
      let reactions = target.reactions || [];
      for (const [emoji, x] of mine) {
        const has = reactions.some((r) => mineOf(r) && emojiOf(r) === emoji);
        if (has === x.on || x.until < now) { mine.delete(emoji); continue; }   // Graph agrees, or it's had long enough
        reactions = x.on ? reactions.concat([{ reactionType: x.reactionType, user: { user: { id: meId } } }])
          : reactions.filter((r) => !(mineOf(r) && emojiOf(r) === emoji));
      }
      if (!mine.size) tab.myReactions.delete(key);
      return reactions === (target.reactions || []) ? target : Object.assign({}, target, { reactions });
    };
    const post = fix(m, '/' + m.id);
    if (!post.replies) return post;
    const replies = post.replies.map((r) => fix(r, m.id + '/' + r.id));
    return replies.every((r, i) => r === post.replies[i]) ? post : Object.assign({}, post, { replies });
  }

  /**
   * Deletes one of Sean's messages, or restores it (Undo), then sends the page the message as it now is (for a reply, its
   * post): the page shows the change at once and puts this answer in its place. One at a time per message, as reactions
   * are, so an Undo clicked while its delete is under way waits for it; it marks the message restoring as it arrives.
   * @param m { type: 'delete' or 'undoDelete', id, replyTo?: the post a reply is under }
   */
  deleteOrUndo(tab, m) {
    if (typeof m.id !== 'string') return;
    const key = postIdOf(tab, m.replyTo) + '/' + m.id;
    const undo = m.type === 'undoDelete';
    if (undo) tab.restoring.add(key);
    const run = (tab.deleting.get(key) || Promise.resolve()).then(() => (undo ? this.undoNow(tab, m, key) : this.deleteNow(tab, m, key))).catch((e) => this.log(e));
    tab.deleting.set(key, run);
    return run;
  }

  /**
   * Delete: only a message of Sean's that the tab holds and isn't deleted, and not in a tab whose Delete is off. Anything
   * else isn't sent to Teams: the page gets the message back as held, so its quick look doesn't stay.
   */
  async deleteNow(tab, m, key) {
    const me = await this.me();
    const at = this.stillOpen(tab) && this.locate(tab, m.id, m.replyTo);
    if (!at) return;   // closed, or a message the tab doesn't hold
    if (!fromMe(at.target, me.id) || at.target.deletedDateTime || tab.noDelete) {
      this.sendMessage(tab, at.post, me.id);
      if (tab.noDelete) this.sendNote(tab, m.id, NO_CHANNEL_DELETE);
      return;
    }
    const r = await this.senderFor(me).softDelete(this.deleteRef(tab, at, me.id));
    const now = this.stillOpen(tab) && this.locate(tab, m.id, m.replyTo);
    if (!now) return;   // closed meanwhile
    if (r.ok) {
      tab.beforeDelete.set(key, at.target);   // as held when asked: a poll meanwhile may have brought Teams' deleted copy
      const post = this.replaceHeld(tab, now, Object.assign({}, now.target, { deletedDateTime: new Date().toISOString() }));
      // Graph can answer with the message as it was for a few seconds after; it stays deleted over those answers
      tab.deleteHolds.set(key, { deleted: true, until: Date.now() + REACTION_SETTLE_MS });
      this.sendMessage(tab, post, me.id);
      this.mirror.write(this.conv(tab), tab.messages);
    } else if (r.refused) {
      const off = r.refused === 403 && tab.ref.kind === 'channel';
      this.sendMessage(tab, now.post, me.id);   // first: the message as it was, which the note then goes on
      this.sendNote(tab, m.id, off ? NO_CHANNEL_DELETE : `Teams refused the delete (${r.refused}).`);
      if (off) { tab.panel.webview.postMessage({ type: 'deleteOff', reason: NO_CHANNEL_DELETE }); tab.noDelete = true; }
    } else {   // the page keeps its deleted look; the next poll sends Teams' copy
      tab.deleteHolds.delete(key);
      tab.unsure.add(key);
      this.sendNote(tab, m.id, NO_ANSWER);
    }
  }

  /**
   * Undo: only for a message of Sean's that the tab holds deleted, or whose last change had an unknown outcome. Anything
   * else isn't sent to Teams: the page gets the message back as held, without "Restoring…".
   */
  async undoNow(tab, m, key) {
    const me = await this.me();
    const at = this.stillOpen(tab) && this.locate(tab, m.id, m.replyTo);
    if (!at || !fromMe(at.target, me.id) || !(at.target.deletedDateTime || tab.unsure.has(key))) {
      tab.restoring.delete(key);
      if (at) this.sendMessage(tab, at.post, me.id);
      return;
    }
    const ref = this.deleteRef(tab, at, me.id);
    const r = await this.senderFor(me).softDelete(ref, { undo: true });
    const now = this.stillOpen(tab) && this.locate(tab, m.id, m.replyTo);
    if (!now) return;   // closed meanwhile
    if (r.ok) {
      tab.deleteHolds.set(key, { deleted: false, until: Date.now() + REACTION_SETTLE_MS });   // in place of the delete's
      tab.unsure.delete(key);
      const fetched = await this.fetchAgain(ref);
      const held = this.stillOpen(tab) && this.locate(tab, m.id, m.replyTo);
      if (!held) return;   // closed meanwhile
      // Teams' copy, else chirp's from before its delete, else the one it holds; a post keeps the replies it holds
      const copy = [fetched, tab.beforeDelete.get(key), held.target].find((x) => x && !x.deletedDateTime);
      if (!copy) return;   // the page keeps "Restoring…" until a poll brings the message back
      const post = this.replaceHeld(tab, held, copy);
      tab.restoring.delete(key);
      tab.beforeDelete.delete(key);
      this.sendMessage(tab, post, me.id);
      this.mirror.write(this.conv(tab), tab.messages);
    } else if (r.refused) {
      tab.restoring.delete(key);
      this.sendMessage(tab, now.post, me.id);   // still deleted
      this.sendNote(tab, m.id, `Teams refused to restore it (${r.refused}).`);
    } else {   // "Restoring…" stays until the next poll sends Teams' copy
      tab.deleteHolds.delete(key);
      tab.unsure.add(key);
      this.sendNote(tab, m.id, NO_ANSWER);
    }
  }

  /**
   * Where Graph deletes or restores the message `at` names (from locate): a chat message through Sean's user; a post, or
   * a reply under its post, through the channel.
   */
  deleteRef(tab, at, meId) {
    const id = at.target.id;
    return tab.ref.kind === 'chat' ? { kind: 'chat', userId: meId, chatId: tab.ref.id, id }
      : { kind: 'channel', teamId: tab.ref.teamId, channelId: tab.ref.id, id, postId: at.target === at.post ? undefined : at.post.id };
  }

  /**
   * The message at `ref` (from deleteRef) as Graph has it now; null when the fetch fails (logged) or answers another.
   * Given `notFound`, a fetch answered 404 gives that instead of null; given `noAnswer`, so does a fetch that may work
   * when asked again: a timeout or a network error (no HTTP status), a 429 or a 5xx.
   */
  async fetchAgain(ref, notFound = null, noAnswer = null) {
    try {
      const m = ref.kind === 'chat' ? await this.api.chatMessage(this.g, ref.chatId, ref.id)
        : await this.api.channelMessage(this.g, ref.teamId, ref.channelId, ref.id, ref.postId);
      return m && m.id === ref.id ? m : null;
    } catch (e) {
      this.log(e);
      if (e && e.status === 404) return notFound;
      return !e || e.status == null || e.status === 429 || e.status >= 500 ? noAnswer : null;
    }
  }

  /**
   * Puts `copy` in the tab in place of the message `at` names (from locate). A post keeps the replies the tab holds, since
   * Graph answers a post without them. Returns the post it is in, as now held.
   */
  replaceHeld(tab, at, copy) {
    const post = at.target !== at.post ? Object.assign({}, at.post, { replies: at.post.replies.map((x) => (x === at.target ? copy : x)) })
      : tab.ref.kind === 'channel' ? Object.assign({}, copy, { replies: at.post.replies }) : copy;
    const i = tab.messages.indexOf(at.post);
    if (i >= 0) tab.messages[i] = post;
    return post;
  }

  /** Sends the page one message as the tab holds it: a chat message, or a post with its replies. */
  sendMessage(tab, post, meId) { tab.panel.webview.postMessage({ type: 'messages', messages: [this.view(tab, post, meId)] }); }
  /** A note on a message, such as a refusal. */
  sendNote(tab, id, text) { tab.panel.webview.postMessage({ type: 'note', id, text }); }

  /** Whether the tab is still open: a tab closed and opened again while a call was out is another tab. */
  stillOpen(tab) { return this.tabs.get(tab.key) === tab; }

  /**
   * A polled message with Sean's recent deletes and Undos kept over it while Graph catches up, as keepMyReactions keeps
   * his reactions: a message he deleted stays deleted, and one he restored stays restored (a post keeping the polled
   * replies). A hold ends once Graph agrees, or after REACTION_SETTLE_MS; a restore Graph still doesn't show by then is
   * unsure, so the page gets Teams' copy, with Undo again.
   */
  keepMyDeletes(tab, m) {
    if (!tab.deleteHolds.size) return m;
    const now = Date.now();
    const fix = (copy, held, key) => {
      const hold = tab.deleteHolds.get(key);
      if (!hold) return copy;
      const gone = !!copy.deletedDateTime;
      if (gone === hold.deleted || hold.until < now) {   // Graph agrees, or it's had long enough
        tab.deleteHolds.delete(key);
        if (gone && !hold.deleted) tab.unsure.add(key);
        return copy;
      }
      if (hold.deleted) return held && held.deletedDateTime ? Object.assign({}, copy, { deletedDateTime: held.deletedDateTime }) : copy;
      if (!held || held.deletedDateTime) return copy;
      return Array.isArray(copy.replies) ? Object.assign({}, held, { replies: copy.replies }) : held;
    };
    const heldPost = tab.messages.find((x) => x.id === m.id);
    const post = fix(m, heldPost, '/' + m.id);
    if (!post.replies) return post;
    const heldReplies = new Map(((heldPost && heldPost.replies) || []).map((r) => [r.id, r]));
    const replies = post.replies.map((r) => fix(r, heldReplies.get(r.id), m.id + '/' + r.id));
    return replies.every((r, i) => r === post.replies[i]) ? post : Object.assign({}, post, { replies });
  }

  /** Whether a delete or Undo of the message, or of one of its replies, had an unknown outcome. */
  isUnsure(tab, m) {
    return tab.unsure.has('/' + m.id) || (m.replies || []).some((r) => tab.unsure.has(m.id + '/' + r.id));
  }

  /** Before a polled message is sent: an unknown outcome is settled by the copy the page now gets, which loses its
   * "Restoring…"; so does anything not deleted. */
  settleMarks(tab, m) {
    for (const [x, key] of [[m, '/' + m.id], ...(m.replies || []).map((r) => [r, m.id + '/' + r.id])]) {
      if (tab.unsure.delete(key) || !x.deletedDateTime) tab.restoring.delete(key);
    }
  }

  /**
   * A poll reads only the newest page, so it never brings a message loaded with older ones, or a reply under an older
   * post. Such a message whose last change had an unknown outcome, or whose restore's hold has run out, is fetched:
   * Teams' copy replaces the one held. A 404 counts as deleted, since Graph answers a deleted reply fetched alone so. A
   * timeout, a network error, a 429 or a 5xx leaves the message as it is, with nothing sent or written, for the next
   * poll to fetch again; any other failure leaves the held copy standing. Once settled, the page gets the message
   * without "Restoring…". A delete's hold that has run out on such a message just ends.
   * @param items the poll's page, as Graph gave it
   */
  async settleUnbrought(tab, items, meId) {
    if (!tab.unsure.size && !tab.deleteHolds.size) return;
    const polled = new Map(items.map((x) => [x.id, x]));
    const now = Date.now();
    const due = [];
    for (const post of tab.messages) {
      for (const target of [post, ...(post.replies || [])]) {
        const replyTo = target === post ? '' : post.id;
        const key = replyTo + '/' + target.id;
        const brought = polled.has(post.id) && (!replyTo || (polled.get(post.id).replies || []).some((r) => r.id === target.id));
        const unsure = tab.unsure.has(key), hold = tab.deleteHolds.get(key);
        if (brought || !(unsure || (hold && hold.until < now))) continue;
        if (!unsure && hold.deleted) tab.deleteHolds.delete(key);   // a delete's hold just ends
        else due.push({ key, id: target.id, replyTo, unsure, hold });
      }
    }
    const notFound = {}, noAnswer = {};   // the fetch's answers to a 404, and to a failure worth asking again
    for (const d of due) {
      if (!this.stillOpen(tab)) return;
      const at = this.locate(tab, d.id, d.replyTo);
      if (!at) continue;
      const fetched = await this.fetchAgain(this.deleteRef(tab, at, meId), notFound, noAnswer);
      if (fetched === noAnswer) continue;   // left as it is: the next poll fetches it again
      const held = this.stillOpen(tab) && this.locate(tab, d.id, d.replyTo);
      // only if the key is as it was before the fetch: a Delete or Undo that ran meanwhile wins
      const same = tab.unsure.has(d.key) === d.unsure && tab.deleteHolds.get(d.key) === d.hold && (d.unsure || d.hold.until < Date.now());
      if (!held || !same) continue;
      // after a 404, the held copy marked deleted at the time the answer came back, as Delete marks it after its 204
      const copy = fetched === notFound ? Object.assign({}, held.target, { deletedDateTime: new Date().toISOString() })
        : fetched && keepShown(fetched, held.target);
      const post = copy ? this.replaceHeld(tab, held, copy) : held.post;
      tab.unsure.delete(d.key);
      tab.deleteHolds.delete(d.key);
      tab.restoring.delete(d.key);
      this.sendMessage(tab, post, meId);
      this.mirror.write(this.conv(tab), tab.messages);
    }
  }

  /** Copy link: the message's Teams link goes on the clipboard, and the page shows "Link copied". Only an https link. */
  async copyLink(tab, m) {
    const at = this.locate(tab, m.id, m.replyTo);
    if (!at || !hasLink(at.target)) return;
    await vscode.env.clipboard.writeText(at.target.webUrl);
    tab.panel.webview.postMessage({ type: 'copied', id: m.id });
  }

  /** Said once for a tab: he has it open, and has gone to it. */
  tellOpened(tab) {
    if (tab.opened) return;
    tab.opened = true;
    this.onOpened(tab.key);
  }

  /**
   * Marks the chat read in Teams, only while its tab is on screen, the window has focus, and it is the tab he is in: the
   * active one, which a click in it or on its tab makes it, or one he opened (`picked`) and left while it loaded. VS Code
   * can say of a window that it has no focus for as long as he works in it: he is in its active tab all the same while
   * that tab's own page says that it has the keyboard (`typing`), or as he has just opened it there (`opening`; note 620,
   * "A visit clears the number"). A chat that is merely on screen, beside the tab he works in, isn't read (Sean,
   * 2026-12-24). Read up to the newest message the tab shows, in Teams' time: this machine's clock may run ahead. Teams
   * keeps no read time for a channel: its tab is only told of (onChannelShown), with what it shows.
   * A mark that Teams refuses fails nothing else: it goes again at his next visit, and onMarkRefused sees to it until
   * then, but for a visit from before a Sign Out. While that one waits as Teams asked (markWaits), a visit asks nothing.
   */
  async maybeMarkRead(tab, picked = false) {
    const here = this.isFocused() ? tab.panel.active || picked : tab.panel.active && (tab.typing || tab.opening);
    if (!tab.panel.visible || !here) return;
    if (tab.ref.kind === 'channel') { if (this.onChannelShown) this.onChannelShown(tab.key, (m) => this.showsMessage(tab, m)); return; }
    if (!this.unreadIn(tab) || this.markWaits(tab.ref.id, tab.upTo)) return;
    // what he sees now: by Teams' answer he may have left, and somebody written since
    const me = this.meId(), { upTo } = tab, shown = newestTime(tab.messages);
    let refused = null;
    tab.pendingRead = false; tab.marking = true;
    try { await this.api.markChatRead(this.g, tab.ref.id, (await this.me()).id, this.tenantId()); } catch (e) { refused = e; }
    tab.marking = false;
    if (!refused) return this.onRead(tab.ref.id, shown);
    tab.pendingRead = true; this.log(refused);
    if (this.meId() === me) this.onMarkRefused(tab.ref.id, upTo, refused);
  }

  /** A chat was marked read without its tab, up to the message at `iso`: a visit has nothing more to mark than what came
   * after that. */
  wasMarked(chatId, iso) {
    const tab = this.tabs.get(keyOf({ kind: 'chat', id: chatId }));
    if (tab && !(Date.parse(tab.upTo) > Date.parse(iso))) tab.pendingRead = false;
  }

  /** Whether a visit to a chat's tab has anything to mark: something new it has heard of itself (pendingRead), or the
   * list has the chat unread, he having marked it so in Teams, and no mark is out (`marking`): the window and the page
   * both say that he is there. Not for what the tab hasn't got yet: its next poll has. */
  unreadIn(tab) {
    if (tab.pendingRead) return true;
    const chat = !tab.marking && this.getChat(tab.ref.id);
    return !!chat && model.isUnread(chat, this.meId()) && Date.parse(chat.lastMessagePreview.createdDateTime) <= Date.parse(tab.upTo);
  }

  /** Whether a channel's tab shows a message: a post it holds, or one of the replies its post's card shows unasked (the
   * host isn't told which cards he opened further). */
  showsMessage(tab, { id, postId }) {
    const post = tab.messages.find((x) => x.id === (postId || id));
    return !!post && (post.id === id || (post.replies || []).slice(-REPLIES_SHOWN).some((r) => r.id === id));
  }

  /** The channel tab he is in, told of again: the search may find a mention that its tab already shows. */
  channelsShown() {
    for (const tab of this.tabs.values()) if (tab.ref.kind === 'channel') this.maybeMarkRead(tab).catch((e) => this.log(e));
  }

  /** The window has its focus back: the chat whose tab he is in is marked read, and the conversation whose tab is the
   * active one, once loaded, is brought to the front again, so the window used last wins (note 250). */
  onFocus() {
    for (const tab of this.tabs.values()) this.maybeMarkRead(tab).catch((e) => this.log(e));
    const active = [this.front, ...this.tabs.values()].find((t) => t && t.panel.active);
    if (active && active.loaded && this.isFocused()) this.toFront(active);
  }

  toFront(tab) {
    this.front = tab;
    if (this.onFront) this.onFront(tab.ref);
    const file = this.mirror.pathFor(tab.ref.id);
    if (file) this.mirror.setCurrent(file);
  }

  /** Closes every conversation tab (the part is switched off). */
  closeAll() { this.items.closeAll(); }
  /** What they showed is no longer this window's (Sign Out, another account): they close and are forgotten. */
  dropAll() { this.items.dropAll(); this.files.clear(); }

  /**
   * Every loaded tab's copy written again, as it holds its messages: a conversation's TL;DR came, changed or went (note
   * 630), as Email's Threads.recopy. current.teams follows, as at any write. A write that fails is logged, and the
   * other tabs are written all the same.
   */
  recopy() {
    for (const tab of this.tabs.values()) {
      if (!tab.loaded) continue;
      try { this.mirror.write(this.conv(tab), tab.messages); } catch (e) { this.log(e); }
    }
  }

  /** The file of the chirp tab most recently in front, while it is open and on screen. */
  activeConversationFile() {
    const t = this.front;
    if (!t || !this.tabs.has(t.key) || !t.panel.visible) return null;
    return this.mirror.pathFor(t.ref.id);
  }
}

module.exports = { Conversations, viewMessage, keyOf, OPEN_TAB_MS, VIEW_TYPE };
