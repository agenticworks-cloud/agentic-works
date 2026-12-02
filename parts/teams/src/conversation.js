'use strict';
// Conversation tabs: each open chat or channel as a webview panel, polled while open, mirrored to ~/.chirp, and (chats
// only) marked read in Teams only while Sean can see it; and each message's More options: Reply with quote, Copy link,
// and Delete with Undo (design 101, "A chat tab", "A channel tab", "Read state" and "More options on a message").
const vscode = require('vscode');
const crypto = require('crypto');
const { textToHtml } = require('./html');
const model = require('./model');
const { createSender } = require('./sender');
const { keepShown } = require('./deletions');
const { quoteOf } = require('./quotes');
const openChat = require('./openChat');

const OPEN_TAB_MS = 5000;
const REACTION_SETTLE_MS = 30000;   // how long a reaction change is kept over polled answers that don't have it yet
const CHAT_TRIES = 12;   // how many times a tab looks again for Perch's command after it first loads
const CHAT_PAGE = 50, CHANNEL_PAGE = 20;
const VIEW_TYPE = 'chirp.conversation';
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
 */
function viewMessage(m, meId, nameOf = () => null, restoring = new Set(), postId = '') {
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
    time: m.createdDateTime,
    html: gone ? '' : m.body && m.body.contentType === 'text' ? textToHtml(m.body.content || '') : (m.body && m.body.content) || '',
    edited: !gone && !!m.lastEditedDateTime,
    subject: gone ? null : m.subject || null,
    reactions: gone ? [] : [...groups].map(([emoji, g]) => ({ emoji, count: g.count, who: whoText(g), mine: g.mine })),
    attachments: gone ? [] : (m.attachments || []).filter((a) => a.contentType === 'reference' && /^https:\/\//.test(a.contentUrl || '')).map((a) => ({ name: a.name, url: a.contentUrl })),
    deleted: gone,
    restoring: gone && restoring.has(postId + '/' + m.id),
    quote: gone ? null : quoteOf(m),
    link: hasLink(m),
  };
  if (m.replies) v.replies = m.replies.map((r) => viewMessage(r, meId, nameOf, restoring, m.id));
  return v;
}

/** What changes when a message is edited, deleted, or (for a post) gets a reply. */
const signature = (m) => [m.lastModifiedDateTime || m.lastEditedDateTime || '', m.deletedDateTime || '', ...(m.replies || []).map((r) => r.id + '@' + (r.lastModifiedDateTime || '') + '@' + (r.deletedDateTime || ''))].join('|');

class Conversations {
  /**
   * @param o.api, o.g          Graph endpoints and transport
   * @param o.me()              Sean's { id, displayName } (a promise: fetched once)
   * @param o.meId()            his id if known yet, else null
   * @param o.tenantId()        for markChatRead
   * @param o.getChat(id)       the chat as the last chat-list poll saw it, or undefined
   * @param o.getChannel(teamId, id)  { team, name } from the teams list, or undefined
   * @param o.onRead(chatId)    a chat was marked read (the sidebar un-bolds it)
   * @param o.onOpened(key)     a conversation was opened (its mention clears)
   * @param o.addPoller(run, everyMs)
   * @param o.saved             the open tabs, kept for a host that closes them (savedTabs.js); optional
   * @param o.prefs             a Memento for the emoji picker's recent emoji and skin tone (globalState); optional
   */
  constructor(o) {
    Object.assign(this, o);
    this.tabs = new Map();
    this.front = null;   // the tab most recently in front
  }

  /** `preserveFocus`: a tab opened again from the saved list, not by the user. */
  open(ref, { preserveFocus = false } = {}) {
    const key = keyOf(ref);
    const tab = this.tabs.get(key);
    if (tab) { tab.panel.reveal(); if (tab.loaded) this.onOpened(key); return tab; }
    const where = preserveFocus ? { viewColumn: vscode.ViewColumn.Active, preserveFocus: true } : vscode.ViewColumn.Active;
    const panel = vscode.window.createWebviewPanel(VIEW_TYPE, this.titleFor(ref), where, { enableScripts: true, retainContextWhenHidden: true, localResourceRoots: [vscode.Uri.joinPath(this.extensionUri, 'media')] });
    const made = this.attach(panel, ref);
    made.picked = !preserveFocus;
    return made;
  }

  restore(panel, state) {
    if (!state || !state.ref || this.tabs.has(keyOf(state.ref))) { panel.dispose(); return; }   // no memory, or reopened already
    this.attach(panel, state.ref);
  }

  /** The ref with the names it needs, so a tab restored after a reload has a title before the lists load. */
  named(ref) {
    if (ref.kind === 'channel') {
      const c = this.getChannel && this.getChannel(ref.teamId, ref.id);
      return c ? Object.assign({}, ref, { team: c.team, name: c.name }) : ref;
    }
    const chat = this.getChat(ref.id);
    return chat ? Object.assign({}, ref, { name: model.chatName(chat, this.meId()) }) : ref;
  }
  titleFor(ref) {
    const r = this.named(ref);
    if (r.kind === 'channel') return r.team && r.name ? `${r.team} › ${r.name}` : 'Teams channel';
    return r.name || 'Teams chat';
  }

  attach(panel, ref) {
    const key = keyOf(ref);
    const tab = { key, ref: this.named(ref), panel, messages: [], next: null, pendingRead: false, loaded: false, poller: null,
      // Delete and Undo: by message key (see locate), the queue, Undos under way, holds over stale polls, copies from
      // before chirp's deletes and changes whose outcome is unknown; and whether Teams refused a delete in this channel
      deleting: new Map(), restoring: new Set(), deleteHolds: new Map(), beforeDelete: new Map(), unsure: new Set(), noDelete: false,
      // wasActive: as last seen, to tell the user making the tab active from other view changes. picked: the user opened
      // it, or made it active before its first load finished, so that load is in front whatever focus the window reports
      wasActive: !!panel.active, picked: false };
    this.tabs.set(key, tab);
    panel.title = this.titleFor(tab.ref);
    if (this.saved) this.saved.opened(key, tab.ref, panel.title);
    // the Activity Bar's two people, in each kind of theme's colour (a tab's icon isn't recoloured for the theme)
    panel.iconPath = { light: vscode.Uri.joinPath(this.extensionUri, 'media', 'teams-tab-light.svg'),
      dark: vscode.Uri.joinPath(this.extensionUri, 'media', 'teams-tab-dark.svg') };
    panel.webview.options = { enableScripts: true, localResourceRoots: [vscode.Uri.joinPath(this.extensionUri, 'media')] };
    panel.webview.html = this.html(panel.webview);
    panel.webview.onDidReceiveMessage((m) => this.receive(tab, m).catch((e) => this.log(e)));
    panel.onDidChangeViewState(() => {
      // VS Code makes a panel active only for the user's own move in this window: made active before it loaded, it is picked
      if (panel.active && !tab.wasActive && !tab.loaded) tab.picked = true;
      tab.wasActive = !!panel.active;
      if (panel.active) this.toFront(tab);
      if (panel.visible) this.maybeMarkRead(tab).catch((e) => this.log(e));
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

  html(webview) {
    const nonce = crypto.randomBytes(16).toString('base64');
    const media = vscode.Uri.joinPath(this.extensionUri, 'media');
    const css = webview.asWebviewUri(vscode.Uri.joinPath(media, 'conversation.css'));
    const js = webview.asWebviewUri(vscode.Uri.joinPath(media, 'conversation.js'));
    const emoji = webview.asWebviewUri(vscode.Uri.joinPath(media, 'emoji-data.js'));
    const csp = webview.cspSource;
    return `<!doctype html><html><head><meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src ${csp}; img-src ${csp} https: data:; script-src 'nonce-${nonce}';">
<link rel="stylesheet" href="${css}"></head><body><script nonce="${nonce}" src="${emoji}"></script><script nonce="${nonce}" src="${js}"></script></body></html>`;
  }

  async receive(tab, m) {
    if (!m) return;
    if (m.type === 'ready') return this.firstLoad(tab);
    if (m.type === 'older') return this.older(tab);
    if (m.type === 'openChat') return this.openChat(tab);
    if (m.type === 'link') {
      if (!/^https:\/\//i.test(String(m.url || ''))) return;
      // a SharePoint file opens in the browser, or, for types SharePoint won't show (like .html), downloads without a word
      if (m.attachment) vscode.window.showInformationMessage(`chirp: opening ${String(m.attachment)} in your browser. SharePoint downloads files it can't show (like .html) instead; look in your Downloads.`);
      await vscode.env.openExternal(vscode.Uri.parse(m.url));
      return;
    }
    if (m.type === 'send') return this.send(tab, m);
    if (m.type === 'react') return this.react(tab, m);
    if (m.type === 'delete' || m.type === 'undoDelete') return this.deleteOrUndo(tab, m);
    if (m.type === 'copyLink') return this.copyLink(tab, m);
    if (m.type === 'emojiPrefs') return this.saveEmojiPrefs(m);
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

  /** Opens the conversation's chat, and says under the footer where it is when it is not here. */
  async openChat(tab) {
    const me = await this.me();
    const spec = openChat.conversationSpec(tab.ref, this.conv(tab), tab.ref.kind === 'chat' ? this.getChat(tab.ref.id) : undefined, me.id);
    const note = await openChat.open(vscode, spec);
    if (note && this.tabs.has(tab.key)) tab.panel.webview.postMessage({ type: 'chatNote', text: note });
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
    return { kind: 'chat', id: r.id, name: r.name || tab.panel.title, members: chat ? (chat.members || []).map((x) => x.displayName).filter(Boolean) : [] };
  }

  /** A page of the newest messages (or channel posts), oldest first, and the link to older ones. Deleted ones are kept,
   * marked; keepShown decides which of them the tab holds. */
  async fetchPage(tab, next) {
    if (tab.ref.kind === 'channel') {
      const { posts, next: n } = await this.api.channelMessages(this.g, tab.ref.teamId, tab.ref.id, next ? { next } : { top: CHANNEL_PAGE });
      return { items: posts.filter(real).map((p) => Object.assign({}, p, { replies: p.replies || [] })).reverse(), next: n };
    }
    const { messages, next: n } = await this.api.chatMessages(this.g, tab.ref.id, next ? { next } : { top: CHAT_PAGE });
    return { items: messages.filter(real).reverse(), next: n };
  }

  /** The first load; if it fails, the tab says so and its poller keeps trying. */
  async firstLoad(tab) {
    try { await this.load(tab); }
    catch (e) {
      this.log(e);
      tab.panel.webview.postMessage({ type: 'error', text: "Couldn't load this conversation. Retrying." });
      if (!tab.poller && this.tabs.has(tab.key)) { tab.poller = this.addPoller(() => this.poll(tab.key), OPEN_TAB_MS); tab.poller.start(); }
    }
  }

  async load(tab) {
    const me = await this.me();
    const { items, next } = await this.fetchPage(tab);
    tab.messages = items.map((x) => keepShown(x)).filter(Boolean);
    tab.next = next;
    const conv = this.conv(tab);
    const chat = await this.checkChat(tab);
    this.setTitle(tab, this.titleFor(tab.ref));
    tab.header = this.headerOf(tab, conv, me.id);
    tab.panel.webview.postMessage({ type: 'init', ref: tab.ref, title: tab.panel.title, members: conv.members || [], kind: conv.kind, me: { id: me.id }, canSend: this.canSend(tab), chat, people: this.people(tab, me.id), emoji: this.emojiPrefs() });
    tab.panel.webview.postMessage({ type: 'messages', reset: true, more: !!next, messages: tab.messages.map((x) => this.view(tab, x, me.id)) });
    if (!this.tabs.has(tab.key)) return;   // closed meanwhile (signing out): nothing is written
    const file = this.mirror.write(conv, tab.messages);
    const picked = tab.picked; tab.picked = false;   // the user's pick is spent by the first load that completes
    if (this.front === tab || tab.panel.active) {
      this.front = tab;
      // current.teams only for the active tab, with the window focused or the conversation picked: a tab restored behind
      // another, or in a window that reports no focus, isn't brought to the front by its load (root note 113)
      if (tab.panel.active && (picked || this.isFocused())) this.mirror.setCurrent(file);
      if (this.onFront) this.onFront(tab.ref);
    }
    this.onOpened(tab.key);
    if (tab.ref.kind === 'chat') { const chat = this.getChat(tab.ref.id); tab.pendingRead = !chat || model.isUnread(chat, me.id); }
    tab.loaded = true;
    this.watchChat(tab);
    await this.maybeMarkRead(tab);
    if (!tab.poller) { tab.poller = this.addPoller(() => this.poll(tab.key), OPEN_TAB_MS); tab.poller.start(); }
  }

  /** A message as the page draws it: the only place views are made. */
  view(tab, m, meId) { return viewMessage(m, meId, this.namer(tab), tab.restoring); }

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
    return JSON.stringify({ title: this.titleFor(tab.ref), members: conv.members || [], people: this.people(tab, meId) });
  }
  refreshHeader(tab, meId) {
    const conv = this.conv(tab);
    const h = this.headerOf(tab, conv, meId);
    if (h === tab.header) return;
    tab.header = h;
    const v = JSON.parse(h);
    this.setTitle(tab, v.title);
    tab.panel.webview.postMessage(Object.assign({ type: 'header' }, v));
  }

  /** The tab's title, kept with it in the saved list: a tab restored after a reload is known by it (savedTabs.js). */
  setTitle(tab, title) {
    tab.panel.title = title;
    if (this.saved) this.saved.retitled(tab.key, title);
  }

  /** New, edited and (for posts) newly replied-to messages since the last poll; then the held ones it didn't bring. */
  async poll(key) {
    const tab = this.tabs.get(key);
    if (!tab) return;
    if (!tab.loaded) return this.load(tab);
    const me = await this.me();
    this.refreshHeader(tab, me.id);
    const { items } = await this.fetchPage(tab);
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
      if (tab.ref.kind === 'chat' && fresh.some((m) => !fromMe(m, me.id))) { tab.pendingRead = true; await this.maybeMarkRead(tab); }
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

  /** Sends what Sean typed; the page shows it pending until this answers. */
  async send(tab, m) {
    if (!this.canSend(tab)) return;
    const me = await this.me();
    const text = String(m.text || '');
    if (!text.trim()) return;
    const sender = createSender({ api: this.api, g: this.g, meId: me.id, tenantId: this.tenantId() });
    const postId = tab.ref.kind === 'channel' && m.target && m.target.postId;
    const target = tab.ref.kind === 'chat' ? { kind: 'chat', chatId: tab.ref.id }
      : postId ? { kind: 'reply', teamId: tab.ref.teamId, channelId: tab.ref.id, postId: String(postId) }
        : { kind: 'post', teamId: tab.ref.teamId, channelId: tab.ref.id };
    // a quote is checked against the tab's own copy: a chat message, or the target post or one of its replies
    let quote;
    if (m.quoteId != null) {
      const q = m.quoteId;
      const at = typeof q !== 'string' || !q ? null : tab.ref.kind === 'chat' ? this.locate(tab, q)
        : postId ? (q === String(postId) ? this.locate(tab, q) : this.locate(tab, q, String(postId))) : null;
      if (!at || at.target.deletedDateTime) {
        tab.panel.webview.postMessage({ type: 'failed', pendingId: m.pendingId, error: 'Not sent: the quoted message is gone.', retryable: false });
        return;
      }
      quote = at.target;
    }
    // a Retry carries the first attempt's time, so the sender looks for that attempt before posting again
    tab.attempts = tab.attempts || new Map();
    const since = tab.attempts.get(m.pendingId);
    if (since == null) tab.attempts.set(m.pendingId, Date.now());
    const picks = Array.isArray(m.mentions) ? m.mentions.filter((x) => x && typeof x.name === 'string' && typeof x.userId === 'string') : [];
    const r = await sender.send(target, text, Object.assign(since == null ? {} : { since }, picks.length ? { mentions: picks } : {}, quote ? { quote } : {}));
    if (r.ok) tab.attempts.delete(m.pendingId);
    if (!r.ok) {
      if (r.forbidden && tab.ref.kind === 'channel') tab.readOnly = true;
      tab.panel.webview.postMessage({ type: 'failed', pendingId: m.pendingId, error: r.forbidden && tab.ref.kind === 'channel' ? 'Teams refused posting here (403).' : r.error, retryable: !(r.forbidden && tab.ref.kind === 'channel') && r.retryable, forbidden: r.forbidden });
      return;
    }
    const msg = r.message || {};
    if (target.kind === 'reply') {
      const i = tab.messages.findIndex((x) => x.id === target.postId);
      if (i >= 0 && !tab.messages[i].replies.some((x) => x.id === msg.id)) tab.messages[i] = Object.assign({}, tab.messages[i], { replies: tab.messages[i].replies.concat([msg]) });
    } else if (msg.id && !tab.messages.some((x) => x.id === msg.id)) tab.messages.push(tab.ref.kind === 'channel' ? Object.assign({}, msg, { replies: [] }) : msg);
    tab.panel.webview.postMessage({ type: 'sent', pendingId: m.pendingId, message: this.view(tab, msg, me.id) });
    this.mirror.write(this.conv(tab), tab.messages);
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
    const r = await createSender({ api: this.api, g: this.g, meId: me.id }).softDelete(this.deleteRef(tab, at, me.id));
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
    const r = await createSender({ api: this.api, g: this.g, meId: me.id }).softDelete(ref, { undo: true });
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

  /** Marks the chat read in Teams, only while its tab is on screen and the window has focus. */
  async maybeMarkRead(tab) {
    if (tab.ref.kind !== 'chat' || !tab.pendingRead || !tab.loaded) return;
    if (!tab.panel.visible || !this.isFocused()) return;
    tab.pendingRead = false;
    try { await this.api.markChatRead(this.g, tab.ref.id, (await this.me()).id, this.tenantId()); this.onRead(tab.ref.id); }
    catch (e) { tab.pendingRead = true; throw e; }
  }

  /** The window has its focus back: chats on screen are marked read, and the conversation whose tab is the active one,
   * once loaded, is brought to the front again, so the window used last wins (root note 113). */
  onFocus() {
    for (const tab of this.tabs.values()) this.maybeMarkRead(tab).catch((e) => this.log(e));
    const active = [this.front, ...this.tabs.values()].find((t) => t && t.panel.active);
    if (active && active.loaded) this.toFront(active);
  }

  toFront(tab) {
    this.front = tab;
    if (this.onFront) this.onFront(tab.ref);
    const file = this.mirror.pathFor(tab.ref.id);
    if (file) this.mirror.setCurrent(file);
  }

  /** Closes every conversation tab (signing out). */
  closeAll() { for (const tab of [...this.tabs.values()]) tab.panel.dispose(); }

  /** The file of the chirp tab most recently in front, while it is open and on screen. */
  activeConversationFile() {
    const t = this.front;
    if (!t || !this.tabs.has(t.key) || !t.panel.visible) return null;
    return this.mirror.pathFor(t.ref.id);
  }
}

module.exports = { Conversations, viewMessage, keyOf, OPEN_TAB_MS, VIEW_TYPE };
