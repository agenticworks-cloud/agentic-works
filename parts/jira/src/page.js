'use strict';
// Page tabs: each open Confluence page as a webview panel ('jay.page'), editable through pageWrites.js, mirrored to
// ~/.cache/agentic-works/copies/jira/pages/<SPACE>-<id>.confluence, and copied to ~/.cache/agentic-works/current.confluence while it is in front in a focused window (design
// 420, "The page tab" and "How the agent knows the page in front"). The Confluence twin of ticket.js's TicketTab.
const crypto = require('crypto');
const { KEY_RE, NO_LINKS, LINKS_SOURCE } = require('./ticket');
const { parsePageUrl } = require('./pageLinks');
const { createSavedTabs } = require('./savedTabs');
const openChat = require('./openChat');
const { createFrontSignal, createWhy } = require('./front');
const { unwrapSafeLinks } = require('./jiraLinks');

const VIEW_TYPE = 'jay.page';
const TAB_LABEL = 'Confluence';   // one page tab at a time, so its label names the kind; the page shows its own title
const ID_RE = /^\d+$/;
const NO_EDIT = "This sign-in can't edit Confluence";
const READ_ONLY = 'This page is read-only in jay: Edit in Confluence';
const WAITING = 'Waiting for sign-in…';
const CHAT_TRIES = 12;
const messageOf = (e) => (e && Array.isArray(e.messages) && e.messages.length ? e.messages.join('; ') : (e && e.message) || 'Could not load this page');
const isHttps = (u) => typeof u === 'string' && /^https:\/\//i.test(u);
// The op a write message's result is reported under.
const OP_OF = { save: () => 'page', comment: () => 'comment', reply: (m) => 'reply:' + m.parentId, editComment: (m) => 'comment:' + m.id };
const refuse = (kind, message) => ({ ok: false, kind, message, value: null });

/** Why a page can't be edited in jay, or null when it can. */
function readOnlyReason(page, access) {
  if (access !== 'full') return NO_EDIT;
  if (page.editor === 'v1' || page.adf === null) return 'legacy';
  if (page.subtype === 'live') return 'live';
  if (page.status && page.status !== 'current') return 'archived';   // archived (or any other non-current status)
  return null;
}
/** Every comment and reply, flat. */
const allComments = (list) => list.flatMap((c) => [c, ...(c.replies || [])]);

class PageTab {
  /** @param shell { webview, onDidDispose, onDidChangeViewState, reveal, title(), isActive(), isVisible(), dispose() } */
  constructor(owner, pageId, shell) {
    this.owner = owner; this.pageId = pageId; this.shell = shell;
    this.page = null; this.spaceKey = null; this.footer = []; this.inline = []; this.loaded = false;
    this.editing = false; this.reread = false; this.waiting = false; this.disposed = false; this.scrollTo = null; this.chat = false; this.chatTimer = null; this.chatTries = 0;
    // as a ticket tab's (ticket.js): the last active state seen, the user's own opening, and the no-focus line said once
    this.active = !!shell.isActive(); this.picked = false; this.toldUnfocused = false;
    shell.webview.onDidReceiveMessage((m) => this.receive(m).catch((e) => owner.log(e)));
    shell.onDidChangeViewState(() => owner.viewChanged(this));
    shell.onDidDispose(() => owner.closed(this));
  }

  /** Whether Perch can open this item's chat; once it can, it stays so. */
  async checkChat() {
    if (!this.chat) this.chat = await openChat.canOpen(this.owner.vscode);
    return this.chat;
  }

  /** Perch may start after this tab: look again every few seconds (a dozen times), and tell the page when it is there. */
  watchChat() {
    if (this.chat || this.chatTimer || this.disposed || this.chatTries >= CHAT_TRIES) return;
    const stop = () => { clearInterval(this.chatTimer); this.chatTimer = null; };
    this.chatTimer = setInterval(async () => {
      this.chatTries++;   // kept on the tab: a poll or reload that loads it again does not start a fresh dozen
      if (this.disposed) { stop(); return; }
      if (await this.checkChat()) { stop(); this.post({ type: 'chat', chat: true }); } else if (this.chatTries >= CHAT_TRIES) stop();
    }, this.owner.chatEveryMs);
    if (this.chatTimer.unref) this.chatTimer.unref();
  }

  /** Opens the chat, and says under the footer where it is when it is not here. */
  async openChat(spec) {
    const note = await openChat.open(this.owner.vscode, spec);
    if (note) this.post({ type: 'chatNote', text: note });
  }

  post(m) { if (!this.disposed) this.shell.webview.postMessage(m); }
  inFront(picked = false) { return this.owner.front === this && this.shell.isActive() && (picked || this.owner.isFocused()); }
  reason() { return readOnlyReason(this.page, this.owner.access()); }

  /** Fetches the page and what goes with it; renders; mirrors. Throws if the page can't be read. */
  async load() {
    const got = await this.owner.fetchPage(this.pageId);
    const chat = await this.checkChat();
    if (this.disposed) return;
    const first = !this.loaded;
    const { page, space, path, names } = got;
    this.page = page; this.spaceKey = space.key; this.spaceName = space.name; this.footer = got.footer; this.inline = got.inline;
    this.loaded = true; this.reread = false;
    const reason = this.reason();
    this.post({ type: 'render', page, path, space: { key: space.key, name: space.name }, names: Object.fromEntries(names), footer: got.footer, inline: got.inline,
      me: this.owner.me, editable: reason === null, readOnlyReason: reason, browseUrl: page.webUrl, chat, linkRules: this.owner.linkRules() });
    this.watchChat();
    if (this.scrollTo) { this.post({ type: 'scrollTo', commentId: this.scrollTo }); this.scrollTo = null; }
    const file = this.owner.mirror.write(got.view);
    // opening counts as shown; a re-render later only while Sean can see it
    if (first || (this.shell.isVisible() && this.owner.isFocused())) this.owner.onShown(this.pageId);
    // the user's own opening proves the window's focus on the first load only, as for a ticket tab
    const picked = this.picked; this.picked = false;
    if (this.inFront(picked)) { this.owner.mirror.setCurrent(file); this.toldUnfocused = false; }
    else if (file && this.owner.front === this && this.shell.isActive() && !this.toldUnfocused) {
      this.toldUnfocused = true;
      this.owner.log(`current.confluence: page ${this.pageId} loaded in front, but the window reports no focus; not written`);
    }
    if (this.owner.front === this) this.owner.frontChanged();
  }

  async show() {
    this.waiting = false;
    try { await this.load(); } catch (e) {
      // he signed in again while it loaded: it loads again, with the new sign-in, unless he has closed it
      if (e && e.name === 'Replaced') return this.disposed ? undefined : this.show();
      this.owner.log(e);
      if (e && e.name === 'SignInNeeded') {
        // it loads by itself once there is a sign-in for it; one that has no Confluence says so meanwhile
        this.waiting = true;
        const none = this.owner.noConfluence();
        this.post(none ? { type: 'loadError', message: none } : { type: 'waiting', message: WAITING });
        return;
      }
      this.post({ type: 'loadError', message: messageOf(e) });
    }
  }

  /** The 30 s poll: the version number only; the whole page when it moved on, or `stale` to an editing page. */
  async refresh() {
    if (!this.loaded || this.disposed) return;
    const n = await this.owner.confluence.currentVersion(this.pageId);
    if (n === this.page.version.number) return;
    if (this.editing) { this.post({ type: 'stale' }); return; }
    await this.load();
  }

  /** One write: pending, the writer's Result, then (on ok) a re-read and re-render. */
  async write(op, fn) {
    // the last read-back failed: re-read instead of sending, and let Sean decide again on what he now sees
    if (this.reread) {
      let message = 'The page was re-read first; not sent. Try again.';
      try { await this.load(); } catch (e) { this.owner.log(e); message = "Couldn't re-read the page — not sent"; }
      this.post({ type: 'result', op, result: refuse('failed', message) });
      return;
    }
    this.post({ type: 'pending', op });
    let result;
    try { result = await fn(); } catch (e) { this.owner.log(e); result = refuse('failed', messageOf(e)); }
    this.post({ type: 'result', op, result });
    if (!result.ok) return;
    try { await this.load(); } catch (e) { this.owner.log(e); this.reread = true; }
  }

  /** The browser, given the address as a string, which VS Code opens as it is: a Uri's query it decodes and encodes
   *  again, and a Safe Links wrapper's inner "?" would come out "%253F" (note 411; note 320). */
  async openUrl(url) {
    if (!isHttps(url)) return;
    await this.owner.vscode.env.openExternal(url);
  }

  async receive(m) {
    if (!m || typeof m.type !== 'string') return;
    const { owner, pageId } = this;
    switch (m.type) {
      case 'ready': case 'reload': return this.show();
      case 'editing': this.editing = !!m.on; owner.editingChanged(pageId, this.editing); return;
      case 'openChat': if (this.page) await this.openChat(openChat.pageSpec(this.page, { name: this.spaceName }, { hide: this.owner.hide })); return;
      case 'open': if (KEY_RE.test(String(m.key))) await owner.vscode.commands.executeCommand('jay.openTicket', String(m.key)); return;
      case 'openExternal':
        if (m.url !== undefined) return this.openUrl(m.url);
        return this.page ? this.openUrl(this.page.webUrl) : undefined;
      case 'openPage': {
        // a Safe Links address, which the page took by the address inside it, is opened in jay by that address; the
        // browser gets the address as the page sent it (note 411)
        const hit = typeof m.url === 'string' ? parsePageUrl(unwrapSafeLinks(m.url), owner.siteUrl()) : null;
        if (hit) { await owner.open(hit.pageId, { commentId: hit.commentId }); return; }
        return this.openUrl(m.url);
      }
      case 'searchUsers': {
        let users = [];
        try { users = await owner.searchUsers(String(m.query || '')); } catch (e) { owner.log(e); }
        this.post({ type: 'users', requestId: m.requestId, users });
        return;
      }
    }
    const opOf = OP_OF[m.type];
    if (!opOf) return;
    const op = opOf(m);
    const answer = (kind, message) => this.post({ type: 'result', op, result: refuse(kind, message) });
    // No write before the tab has loaded; the page counts an op as pending once sent, so it always gets an answer.
    if (!this.loaded) return answer('failed', 'Not loaded yet');
    if (owner.access() !== 'full') return answer('rejected', NO_EDIT);
    if (!m.adf || typeof m.adf !== 'object' || Array.isArray(m.adf)) return answer('rejected', 'Nothing to save');
    const { writer } = owner;
    switch (m.type) {
      // The conflict base is the version the draft started from, sent by the page; never the host's latest read.
      case 'save': {
        if (this.reason() !== null) return answer('rejected', READ_ONLY);
        if (!Number.isInteger(m.base)) return answer('rejected', 'Missing the version the edit started from; reload');
        if (typeof m.title !== 'string' || !m.title.trim()) return answer('rejected', 'A page needs a title');
        return this.write(op, () => writer.savePage(pageId, { title: m.title.trim(), adf: m.adf, baseVersion: m.base }));
      }
      case 'comment': return this.write(op, () => writer.addComment(pageId, m.adf));
      case 'reply': {
        const kind = m.kind === 'inline' ? 'inline' : 'footer';
        if (!(kind === 'inline' ? this.inline : this.footer).some((c) => c.id === m.parentId)) return answer('rejected', 'That comment is no longer loaded; reload');
        return this.write(op, () => writer.reply(pageId, m.parentId, kind, m.adf));
      }
      case 'editComment': {
        const kind = m.kind === 'inline' ? 'inline' : 'footer';
        if (!Number.isInteger(m.base) || !('loaded' in m)) return answer('rejected', 'Missing the version the edit started from; reload');
        if (!allComments(kind === 'inline' ? this.inline : this.footer).some((c) => c.id === m.id)) return answer('rejected', 'That comment is no longer loaded; reload');
        return this.write(op, () => writer.editComment(pageId, m.id, kind, m.adf, m.base, m.loaded));
      }
    }
  }
}

/**
 * @param o.vscode, o.extensionUri
 * @param o.confluence, o.writer, o.mirror   see src/confluence.js, pageWrites.js, pageMirror.js
 * @param o.onShown(pageId)   a page tab loaded, or came to the front in the focused window
 * @param o.searchUsers(query) → Promise<[{ accountId, displayName }]>   for @-mentions
 * @param o.me           { accountId, displayName }
 * @param o.access()     'full' | 'read' | 'none': what this sign-in may do in Confluence
 * @param o.noConfluence()  optional: why this sign-in has no Confluence, or null
 * @param o.isFocused()  whether this window has focus
 * @param o.siteUrl()    the site, for telling Confluence links from others
 * @param o.linkRules()  optional: { site, pages, projects }, what the tab's links may open in jay (note 411)
 * @param o.workspaceState, o.restoreGraceMs   optional: where the open tabs are kept (savedTabs.js), and the wait
 * @param o.frontChanged()  optional: tells Perch to ask jay.activePageFile again (front.js)
 */
function createPages(o) {
  const { vscode, extensionUri } = o;
  const tabs = new Map();
  const owner = {
    vscode, confluence: o.confluence, writer: o.writer, mirror: o.mirror, me: o.me, front: null,
    access: () => o.access(), noConfluence: () => (o.noConfluence ? o.noConfluence() : null), siteUrl: () => o.siteUrl(), linkRules: () => (o.linkRules ? o.linkRules() : NO_LINKS), searchUsers: (q) => o.searchUsers(q),
    isFocused: () => (o.isFocused ? o.isFocused() : vscode.window.state.focused),
    log: o.log || (() => {}),
    hide: o.hide || ((t) => t),
    chatEveryMs: o.chatEveryMs || 5000,
    onShown: (id) => { if (o.onShown) o.onShown(id); },
    open,
    frontChanged: o.frontChanged || createFrontSignal(vscode),
    // kept with the tab's saved entry, so a tab brought back with no page is known to have had an editor open
    editingChanged(id, on) { saved.dirtied(id, on); },
    /** The page, its space, path, first children, comments and names, as a tab shows and mirrors them. */
    async fetchPage(id) {
      const c = o.confluence;
      const page = await c.page(id);
      const tolerate = async (fn, d) => { try { return await fn(); } catch (e) { owner.log(e); return d; } };
      const ids = page.ancestors.map((a) => a.id);
      const [space, titles, kids, footer, inline] = await Promise.all([
        c.space(page.spaceId), ids.length ? tolerate(() => c.titles(ids), new Map()) : new Map(),
        tolerate(() => c.children(page.id, 'page'), { items: [] }), c.footerComments(id), c.inlineComments(id)]);
      const who = [page.authorId, page.version && page.version.authorId, ...allComments(footer).map((x) => x.authorId), ...allComments(inline).map((x) => x.authorId)];
      const users = await tolerate(() => c.users([...new Set(who.filter(Boolean))]), new Map());
      const names = new Map([...users].map(([k, u]) => [k, u.displayName]));
      const site = o.siteUrl();
      const path = ids.map((a) => ({ id: a, title: titles.get(a) || '…', url: `${site}/wiki/spaces/${encodeURIComponent(space.key)}/pages/${a}` }));
      const children = kids.items.map((k) => ({ id: k.id, title: k.title }));
      const view = { page, spaceKey: space.key, spaceName: space.name, path, children, footer, inline, names,
        footerTotal: Number.isInteger(footer.total) ? footer.total : footer.length,
        authorName: names.get(page.authorId), editorName: page.version ? names.get(page.version.authorId) : undefined };
      return { page, space, path, names, footer, inline, view };
    },
    viewChanged(tab) {
      const active = tab.shell.isActive(), became = active && !tab.active;
      tab.active = active;
      if (!active) { if (owner.front === tab) owner.frontChanged(); return; }
      owner.front = tab;
      // VS Code makes a panel active only for the user's own move in this window, so its focus needs no check then
      if (tab.loaded && (became || owner.isFocused())) toFront(tab);
      else if (became) tab.picked = true;
      owner.frontChanged();
    },
    closed(tab) {
      tab.disposed = true; clearInterval(tab.chatTimer);
      if (tabs.get(tab.pageId) === tab) { tabs.delete(tab.pageId); saved.closed(tab.pageId); }
      if (owner.front === tab) { owner.front = null; owner.frontChanged(); }
      if (tab.spaceKey) o.mirror.closed(tab.spaceKey, tab.pageId);
    },
  };

  function toFront(tab) {
    tab.toldUnfocused = false;
    owner.onShown(tab.pageId);
    const file = o.mirror.pathFor(tab.spaceKey, tab.pageId);
    if (file) o.mirror.setCurrent(file);
  }

  function html(webview) {
    const nonce = crypto.randomBytes(16).toString('base64');
    const media = vscode.Uri.joinPath(extensionUri, 'media');
    const src = (f) => webview.asWebviewUri(vscode.Uri.joinPath(media, f));
    const csp = webview.cspSource;
    const scripts = `<script nonce="${nonce}">${LINKS_SOURCE}</script>` + ['prosemirror.js', 'adfPm.js', 'ticketEditor.js', 'page.js'].map((f) => `<script nonce="${nonce}" src="${src(f)}"></script>`).join('');
    return `<!doctype html><html><head><meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src ${csp}; img-src ${csp} data:; font-src ${csp}; script-src 'nonce-${nonce}';">
<link rel="stylesheet" href="${src('ticket.css')}"><link rel="stylesheet" href="${src('page.css')}"></head><body>${scripts}</body></html>`;
  }

  function attach(panel, pageId) {
    panel.title = TAB_LABEL;   // a tab VS Code restores comes back with its old label (the page's title, from before this): reset it
    panel.webview.options = { enableScripts: true, localResourceRoots: [vscode.Uri.joinPath(extensionUri, 'media')] };
    const tab = new PageTab(owner, pageId, {
      webview: panel.webview, onDidDispose: panel.onDidDispose, onDidChangeViewState: panel.onDidChangeViewState,
      reveal: () => panel.reveal(), title: () => panel.title,
      isActive: () => !!panel.active, isVisible: () => !!panel.visible, dispose: () => panel.dispose(),
      column: () => panel.viewColumn,
    });
    tabs.set(pageId, tab);
    saved.opened(pageId, pageId, panel.title);
    owner.front = tab;
    owner.frontChanged();
    panel.webview.html = html(panel.webview);
    return tab;
  }

  // One page tab at a time: opening another closes the ones with no editor open, so tabs don't pile up. A tab whose
  // user has an editor open (this.editing, from the page) stays, so a half-written edit or comment is never thrown away.
  // Tabs VS Code brought back after a reload, with no page until shown, are closed too, unless a tab has an editor
  // open, maybe one of them: `others`, listed before the new tab opens (savedTabs.js; as Email's, note 320).
  function closeOthers(keep, others) {
    for (const [k, tab] of [...tabs]) if (k !== keep && !tab.editing && !tab.disposed) tab.shell.dispose();
    saved.closeWaiting((id) => tabs.has(id), others);
  }

  /** Opens (or focuses) the page's tab, scrolled to commentId when given. False when jay can't: no Confluence, or not a page id. */
  async function open(pageId, { commentId } = {}) {
    const id = String(pageId);
    if (!ID_RE.test(id) || o.access() === 'none') return false;
    const have = tabs.get(id);
    if (have) {
      const others = saved.others({ visible: have.shell.isVisible(), viewColumn: have.shell.column() });
      have.shell.reveal();
      closeOthers(id, others);
      if (commentId) { if (have.loaded) have.post({ type: 'scrollTo', commentId: String(commentId) }); else have.scrollTo = String(commentId); }
      return true;
    }
    const tab = openPanel(id);
    if (commentId) tab.scrollTo = String(commentId);
    return true;
  }

  /** `preserveFocus`: a tab opened again from the saved list, not by the user. */
  function openPanel(id, { preserveFocus = false } = {}) {
    const others = saved.others();
    const where = preserveFocus ? { viewColumn: vscode.ViewColumn.Active, preserveFocus: true } : vscode.ViewColumn.Active;
    const panel = vscode.window.createWebviewPanel(VIEW_TYPE, 'Confluence page', where,
      { enableScripts: true, retainContextWhenHidden: true, localResourceRoots: [vscode.Uri.joinPath(extensionUri, 'media')] });
    const tab = attach(panel, id);
    tab.picked = !preserveFocus;
    if (!preserveFocus) closeOthers(id, others);
    return tab;
  }

  // the open tabs, for a host that switches jay off and on again in one window (Agentic Works)
  const saved = createSavedTabs({ state: o.workspaceState, key: 'jay.openPages.v1', viewType: VIEW_TYPE, tabGroups: vscode.window.tabGroups, graceMs: o.restoreGraceMs });
  const registration = vscode.window.registerWebviewPanelSerializer(VIEW_TYPE, {
    async deserializeWebviewPanel(panel, state) {
      const id = state && String(state.pageId);
      if (!id || !ID_RE.test(id) || tabs.has(id)) { panel.dispose(); return; }
      attach(panel, id);
    },
  });
  const focusSub = vscode.window.onDidChangeWindowState((s) => {
    const tab = owner.front;
    if (s.focused && tab && tab.loaded && tab.shell.isActive()) toFront(tab);
  });
  const why = createWhy(owner.log, 'jay.activePageFile');
  function noFile(reason) {
    if (tabs.size) why(`${reason} (${tabs.size} page tab${tabs.size === 1 ? '' : 's'} open)`);
    return null;
  }

  return {
    open,
    /** Whether jay has a tab open for the page. */
    has: (pageId) => tabs.has(String(pageId)),
    async refreshVisible() {
      for (const tab of [...tabs.values()]) {
        if (!tab.shell.isVisible()) continue;
        // offline and throttling go back to the tab poller, which backs off; the rest is logged
        try { await tab.refresh(); } catch (e) { if (e && (e.name === 'Offline' || e.status === 429 || e.status === 503)) throw e; owner.log(e); }
      }
    },
    /** The file of the page tab most recently in front in this window, while it is open and on screen. */
    frontFile() {
      const t = owner.front;
      if (!t || t.disposed) return noFile('no page tab in front');
      if (!t.loaded) return noFile(`page ${t.pageId} is not loaded yet`);
      if (!t.shell.isVisible()) return noFile(`page ${t.pageId} is not visible`);
      const file = o.mirror.pathFor(t.spaceKey, t.pageId);
      if (!file) return noFile(`page ${t.pageId} has no mirror file`);
      why(null);
      return file;
    },
    /** Null for the agent, logged once per reason while a page tab is open (jay.activePageFile with agent files off). */
    noFile,
    /** Loads the tabs that were waiting for a sign-in. */
    resumeWaiting() { for (const tab of [...tabs.values()]) if (tab.waiting && !tab.disposed) tab.show(); },
    /** Confluence is not available with this sign-in: the waiting tabs say so; they still load if it comes back (resumeWaiting). */
    unavailable(message) { for (const tab of [...tabs.values()]) if (tab.waiting && !tab.disposed) tab.post({ type: 'loadError', message }); },
    disposeAll() { for (const tab of [...tabs.values()]) tab.shell.dispose(); },
    /** At activate: the tabs kept from before that VS Code does not bring back (savedTabs.js); like a restored tab, one
     *  opened before Confluence is ready waits for it. */
    restoreSaved() {
      saved.restore({ isOpen: (id) => tabs.has(id), open: (e) => { if (ID_RE.test(e.id) && !tabs.has(e.id)) openPanel(e.id, { preserveFocus: true }); }, openTitles: () => [...tabs.values()].map((t) => t.shell.title()) });
    },
    /** Switched off with the window open: the tabs close and are kept. */
    switchOff() { saved.switchOff(() => { for (const tab of [...tabs.values()]) tab.shell.dispose(); }); },
    /** The window is closing: the tabs are left to VS Code, and kept. */
    windowClosing() { saved.windowClosing(); },
    dispose() { registration.dispose(); focusSub.dispose(); saved.dispose(); },
  };
}

module.exports = { createPages, VIEW_TYPE, readOnlyReason };
