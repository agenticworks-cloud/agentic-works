'use strict';
// Ticket tabs: each open Jira ticket as a webview panel ('jay.ticket'), editable through writes.js, mirrored to
// ~/.cache/agentic-works/copies/jira/issues/<KEY>.jira, and copied to ~/.cache/agentic-works/current.jira while it is in front in a focused window (design 410, "The ticket
// tab" and "How the agent knows the ticket in front"). How a tab opens, and comes back after a reload or a restart of the
// extensions, is itemTabs.js's.
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const { chainOf } = require('./tree');
const { confluenceLinksIn, parsePageUrl } = require('./pageLinks');
const { createSavedTabs } = require('./savedTabs');
const { createItemTabs, attr } = require('./itemTabs');
const openChat = require('./openChat');
const { createFrontSignal, createWhy } = require('./front');
const { unwrapSafeLinks } = require('./jiraLinks');
const { follow } = require('./chatIcon');
const { createPictures, ticketFiles } = require('./pictures');

const VIEW_TYPE = 'jay.ticket';
const TAB_LABEL = 'Jira';   // one ticket tab at a time, so its label names the kind; the page's header shows the key
// A Jira issue key: the one pattern jay uses (the host here and in extension.js; media/sidebar.js keeps a copy)
const KEY_RE = /^[A-Z][A-Z0-9_]+-\d+$/;
// What a tab's links may open in jay when its owner has no jay.linkRules answer (note 411)
const NO_LINKS = { site: null, pages: false, projects: [] };
// What a tab's page runs before its own scripts, read once: jiraLinks.js, which classifies links and keys and takes their
// clicks (note 411); chatIcon.js, which draws the icon on the button that opens its chat (note 224); and mediaLabel.js,
// which says what a picture is called (note 410, "Pictures")
const PAGE_SOURCES = ['jiraLinks.js', 'chatIcon.js', 'mediaLabel.js'].map((f) => fs.readFileSync(path.join(__dirname, f), 'utf8'));
const TEXT_FIELDS = new Set(['summary', 'description']);
const SET_FIELDS = new Set(['assignee', 'priority', 'duedate', 'labels']);
const MAX_PARENTS = 10;
// What confluenceSide.js's proxy throws (a SignInNeeded) while Confluence isn't ready: not worth a log line
const CONFLUENCE_WAIT = 'confluenceWait';
const messageOf = (e) => (e && Array.isArray(e.messages) && e.messages.length ? e.messages.join('; ') : (e && e.message) || 'Could not load this ticket');
// The op a write message's result is reported under.
const OP_OF = {
  save: (m) => String(m.field), comment: () => 'comment', editComment: (m) => 'comment:' + m.id, set: (m) => String(m.field),
  assignMe: () => 'assignee', transition: () => 'transition',
};
const WAITING = 'Waiting for sign-in…';
const CHAT_TRIES = 12;
const crumb = (i) => ({ key: i.key, summary: i.summary });
const keyNum = (k) => Number(String(k).split('-').pop()) || 0;
// the ticket tab's Sub-tasks (an epic's Child issues), by key number (2026-12-15)
const childRows = (list) => (list || []).map((i) => ({
  key: i.key, summary: i.summary, type: i.type, status: i.status,
  assignee: i.assignee ? i.assignee.displayName : null,
})).sort((a, b) => keyNum(a.key) - keyNum(b.key));

class TicketTab {
  /** @param title  the tab's own (savedTabs.js) */
  constructor(owner, key, panel, title) {
    this.owner = owner; this.id = key; this.key = key; this.panel = panel; this.title = title;
    this.issue = null; this.comments = []; this.total = 0; this.loaded = false;
    this.pictures = null;   // of its texts (pictures.js)
    // dirty: he typed something in the page. editing: he did, or has an editor open there: the page isn't drawn anew as the
    // ticket changes. Each keeps the tab as he opens another (itemTabs.js)
    this.dirty = false; this.editing = false; this.reread = false; this.transitionList = []; this.waiting = false;
    this.disposed = false; this.chat = false; this.chatTimer = null; this.chatTries = 0;
    // active: as last seen, to tell the user making it active from other view changes. picked: the user opened it or made
    // it active before it loaded, so its next load is in front whatever focus the window reports. toldUnfocused: that
    // current.jira was left alone for the window's focus, said once until it is current again.
    this.active = !!panel.active; this.picked = false; this.toldUnfocused = false;
    panel.webview.onDidReceiveMessage((m) => this.receive(m).catch((e) => owner.log(e)));
    panel.onDidChangeViewState(() => owner.viewChanged(this));
    panel.onDidDispose(() => owner.closed(this));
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

  post(m) { if (!this.disposed) this.panel.webview.postMessage(m); }
  inFront(picked = false) { return this.owner.front === this && this.panel.active && (picked || this.owner.isFocused()); }

  /** Fetches the ticket, its newest comments and its neighbours; renders; mirrors. Throws if the ticket can't be read. */
  async load() {
    const { api } = this.owner;
    const got = await this.owner.fetchTicket(this.key);
    const priorities = await this.owner.priorities();
    const chat = await this.checkChat();
    if (this.disposed) return;
    const first = !this.loaded;
    const { issue, chain } = got;
    this.issue = issue; this.comments = got.comments; this.total = got.total;
    this.loaded = true; this.reread = false;
    this.pictures = createPictures(ticketFiles(api, this.key), { log: this.owner.log, rest: this.owner.rest });
    this.post({ type: 'render', issue, comments: this.comments, total: this.total, pages: got.pages, children: got.children || [], path: chain.path.map(crumb), me: this.owner.me, priorities, browseUrl: api.browseUrl(this.key), chat, pictures: true, linkRules: this.owner.linkRules() });
    this.watchChat();
    const file = this.owner.mirrorTicket(got);
    // opening counts as seen; new content later only while Sean can see it: the tab visible in the focused window
    if (first || (this.panel.visible && this.owner.isFocused())) this.owner.markSeen(this.key);
    // The user's own opening proves this window has the focus, which a remote window has reported false. Only that first
    // load skips the check: a later reload in a window behind another one must not take current.jira back (~/.cache/agentic-works is shared).
    const picked = this.picked; this.picked = false;
    if (this.inFront(picked)) { this.owner.mirror.setCurrent(file); this.toldUnfocused = false; }
    else if (file && this.owner.front === this && this.panel.active && !this.toldUnfocused) {
      this.toldUnfocused = true;
      this.owner.log(`current.jira: ${this.key} loaded in front, but the window reports no focus; not written`);
    }
    if (this.owner.front === this) this.owner.frontChanged();
  }

  async show() {
    this.waiting = false;
    try { await this.load(); } catch (e) {
      // he signed in again while it loaded: it loads again, with the new sign-in, unless he has closed it
      if (e && e.name === 'Replaced') return this.disposed ? undefined : this.show();
      this.owner.log(e);
      // no sign-in yet (a tab restored at startup) or not any more: the tab loads by itself once there is one
      if (e && e.name === 'SignInNeeded') { this.waiting = true; this.post({ type: 'waiting', message: WAITING }); return; }
      this.post({ type: 'loadError', message: messageOf(e) });
    }
  }

  /** The 30 s poll: re-render if the ticket moved on, or tell an editing page that it is stale. */
  async refresh() {
    if (!this.loaded || this.disposed) return;
    const fresh = await this.owner.api.issue(this.key);
    if (fresh.updated === this.issue.updated) return;
    if (this.editing) { this.post({ type: 'stale' }); return; }
    await this.load();
  }

  /** One write: pending, the writer's Result, then (on ok) a re-fetch and re-render. */
  async write(op, fn) {
    // the last read-back failed: re-read instead of sending, and let Sean decide again on what he now sees
    if (this.reread) {
      let message = 'The ticket was re-read first; not sent. Try again.';
      try { await this.load(); } catch (e) { this.owner.log(e); message = "Couldn't re-read the ticket — not sent"; }
      this.post({ type: 'result', op, result: { ok: false, kind: 'failed', message } });
      return;
    }
    this.post({ type: 'pending', op });
    let result;
    try { result = await fn(); } catch (e) { this.owner.log(e); result = { ok: false, kind: 'failed', message: messageOf(e) }; }
    this.post({ type: 'result', op, result });
    if (!result.ok) return;
    try { await this.load(); } catch (e) { this.owner.log(e); this.reread = true; }
  }

  async receive(m) {
    if (!m || typeof m.type !== 'string') return;
    const { api, writer, me } = this.owner;
    const key = this.key;
    switch (m.type) {
      case 'ready': this.owner.typed(m.typed); this.owner.tellIcon(this); return this.show();
      case 'reload': return this.show();
      case 'editing': this.editing = !!m.on; return;
      case 'unsent': this.owner.unsent(this, !!m.on); return;
      case 'typed': this.owner.typed(m.typed); return;
      case 'openChat': if (this.issue) await this.openChat(openChat.ticketSpec(this.issue, { hide: this.owner.hide })); return;
      case 'picture': if (this.pictures) this.post({ type: 'picture', key: m.key, ...await this.pictures.get(m) }); return;
      case 'open': if (KEY_RE.test(String(m.key))) this.owner.open(String(m.key)); return;
      case 'openExternal': {
        // the ticket in Jira, and nothing else: a link in its text is VS Code's to open (media/ticket.js, 2026-12-05)
        if (m.url !== undefined) return;
        await this.owner.vscode.env.openExternal(this.owner.vscode.Uri.parse(api.browseUrl(key)));
        return;
      }
      case 'openPage': {
        if (typeof m.url !== 'string' || !/^https:\/\//i.test(m.url)) return;
        let done = false;
        // a Safe Links address, which the page took by the address inside it, is opened in jay by that address (note 411)
        try { done = !!(this.owner.openPage && await this.owner.openPage(unwrapSafeLinks(m.url))); } catch (e) { this.owner.log(e); }
        // the browser is given the address as a string, which VS Code opens as it is: a Uri's query it decodes and encodes
        // again, and a Safe Links wrapper's inner "?" would come out "%253F" (note 411; note 320)
        if (!done) await this.owner.vscode.env.openExternal(m.url);
        return;
      }
      case 'getTransitions': {
        try { this.transitionList = await api.transitions(key); this.post({ type: 'transitions', list: this.transitionList }); }
        catch (e) { this.owner.log(e); this.post({ type: 'transitions', list: [], error: messageOf(e) }); }
        return;
      }
      case 'searchUsers': {
        const q = String(m.query || '');
        let users = [];
        try { users = m.assignable ? await api.assignable(key, q) : await api.users(q); } catch (e) { this.owner.log(e); }
        this.post({ type: 'users', requestId: m.requestId, users });
        return;
      }
    }
    // No write before the tab has loaded; the page counts an op as pending once sent, so it always gets an answer.
    if (!this.loaded) {
      const op = OP_OF[m.type] && OP_OF[m.type](m);
      if (op) this.post({ type: 'result', op, result: { ok: false, kind: 'failed', message: 'Not loaded yet' } });
      return;
    }
    switch (m.type) {
      // The conflict base is what the draft started from, sent by the page; never the host's latest read.
      case 'save':
        if (!TEXT_FIELDS.has(m.field)) return;
        if (!('base' in m)) { this.post({ type: 'result', op: m.field, result: { ok: false, kind: 'rejected', message: 'Missing the value the edit started from; reload' } }); return; }
        return this.write(m.field, () => writer.saveText(key, m.field, m.value, m.base));
      case 'comment': return this.write('comment', () => writer.addComment(key, m.adf, m.since));
      case 'editComment': {
        if (!('base' in m)) { this.post({ type: 'result', op: 'comment:' + m.id, result: { ok: false, kind: 'rejected', message: 'Missing the value the edit started from; reload' } }); return; }
        if (!this.comments.some((x) => x.id === m.id)) { this.post({ type: 'result', op: 'comment:' + m.id, result: { ok: false, kind: 'rejected', message: 'That comment is no longer loaded; reload' } }); return; }
        return this.write('comment:' + m.id, () => writer.editComment(key, m.id, m.adf, m.base));
      }
      case 'set':
        if (!SET_FIELDS.has(m.field)) return;
        return this.write(m.field, () => writer.setField(key, m.field, m.value));
      case 'assignMe': return this.write('assignee', () => writer.setField(key, 'assignee', me.accountId));
      case 'transition': {
        const tr = this.transitionList.find((x) => x.id === m.id);
        if (tr && tr.hasScreen) { this.post({ type: 'result', op: 'transition', result: { ok: false, kind: 'rejected', message: 'Needs more fields: Open in Jira' } }); return; }
        return this.write('transition', () => writer.transition(key, m.id));
      }
    }
  }
}

/**
 * @param o.vscode, o.api, o.writer, o.mirror, o.events  see src/api.js, writes.js, mirror.js, events.js
 * @param o.getIndex()   the loader's issues by key (may be empty)
 * @param o.me           { accountId, displayName }
 * @param o.isFocused()  whether this window has focus, and he is there (isThere in extension.js)
 * @param o.linkRules()  optional: { site, pages, projects }, what the tab's links may open in jay (note 411)
 * @param o.confluence, o.siteUrl(), o.openPage(url)  optional (design 420): the Confluence api, the site, and the page-tab opener (a boolean)
 * @param o.keepFile(key) optional: true when another view still shows key, so closing jay's tab keeps its file
 * @param o.workspaceState, o.restoreGraceMs, o.handOverMs   optional: where the open tabs are kept (savedTabs.js), and its waits
 * @param o.signedOut()  whether he signed out, in any window: a tab that comes back then closes
 * @param o.canRead()    whether tickets can be read: a tab left as the extensions restarted stays as it is until they can
 * @param o.frontChanged()  optional: tells Perch to ask jay.activeIssueFile again (front.js)
 * @param o.services     optional: the part's context's, for the icon of the button that opens a chat (chatIcon.js)
 * @param o.onComments(issue, comments)  optional: told each read of a ticket and its newest comments (Needs you judges them)
 */
function createTickets(o) {
  const { vscode, extensionUri } = o;
  const tabs = new Map();
  const chatIcon = follow(o.services, (icon) => { for (const tab of tabs.values()) tab.post({ type: 'chatIcon', icon }); });
  let prioritiesP = null;
  const owner = {
    vscode, api: o.api, writer: o.writer, mirror: o.mirror, me: o.me, front: null,
    openPage: o.openPage,
    linkRules: () => (o.linkRules ? o.linkRules() : NO_LINKS),
    isFocused: () => (o.isFocused ? o.isFocused() : vscode.window.state.focused),
    log: o.log || (() => {}),
    hide: o.hide || ((t) => t),
    chatEveryMs: o.chatEveryMs || 5000,
    open,
    frontChanged: o.frontChanged || createFrontSignal(vscode),
    unsent: (tab, on) => items.unsent(tab, on), typed: (titles) => items.typed(titles),
    tellIcon(tab) { const icon = chatIcon.icon(); if (icon) tab.post({ type: 'chatIcon', icon }); },   // with none, the page has its words
    markSeen(key) { o.events.seen(key); o.events.save(); },
    rest: { until: 0 },   // the pictures' (pictures.js): over once there is another sign-in (resumeWaiting)
    priorities() {
      if (!prioritiesP) prioritiesP = o.api.priorities().catch((e) => { owner.log(e); prioritiesP = null; return []; });
      return prioritiesP;
    },
    /**
     * The chain from the loader's index, filled in with extra reads where the index doesn't have it. kids: the ticket's
     * children when the caller has read them already (null: that read failed), so `parent = KEY` is not read twice.
     */
    async chainFor(issue, kids) {
      const index = (o.getIndex && o.getIndex()) || new Map();
      const map = new Map(index);
      const known = index.has(issue.key);
      map.set(issue.key, issue);
      for (const i of kids || []) map.set(i.key, i);
      const tolerate = async (fn) => { try { return await fn(); } catch (e) { owner.log(e); return null; } };
      for (let p = issue.parentKey, n = 0; p && n < MAX_PARENTS; n++) {
        if (!map.has(p)) { const got = await tolerate(() => o.api.issue(p)); if (!got) break; map.set(p, got); }
        p = map.get(p).parentKey;
      }
      if (!known) {
        const add = (list) => { for (const i of list || []) if (!map.has(i.key)) map.set(i.key, i); };
        if (kids === undefined) kids = await tolerate(() => o.api.search(`parent = ${issue.key}`));
        add(kids);
        if (issue.isEpic && kids && kids.length) add(await tolerate(() => o.api.search(`parent in (${kids.map((k) => k.key).join(', ')})`)));
        if (issue.parentKey) add(await tolerate(() => o.api.search(`parent = ${issue.parentKey}`)));
      }
      return chainOf(issue.key, map);
    },
    /** The ticket, its newest 50 comments and its chain, as a tab shows and mirrors them. Throws if the ticket can't be read. */
    async fetchTicket(key) {
      const issue = await o.api.issue(key);
      const { comments, total } = await o.api.comments(key);
      const cs = comments || [];
      if (o.onComments) { try { o.onComments(issue, cs); } catch (e) { owner.log(e); } }
      // its children, read every time: the loader's index may know the ticket but not all of them (2026-12-15)
      let kids = null;
      try { kids = await o.api.search(`parent = ${issue.key}`); } catch (e) { owner.log(e); }
      const chain = await owner.chainFor(issue, kids);
      const pages = await owner.pagesFor(issue, cs);
      return { issue, comments: cs, total: total == null ? cs.length : total, chain, pages, children: childRows(kids || []) };
    },
    /**
     * The Confluence pages the ticket references, [{ url, title }]: links in the description and the loaded comments, then
     * remote links; deduped by page id. Titles: a remote link's (even when the page is also linked in the text), else one
     * Confluence titles() read for the rest, else the URL. Nothing here fails the ticket load; while Confluence isn't ready
     * the read fails at once and nothing is logged. Empty when the Confluence options are absent.
     */
    async pagesFor(issue, comments) {
      const site = o.siteUrl && o.siteUrl();
      if (!site) return [];
      let remote = [];
      try { remote = ((await o.api.remoteLinks(issue.key)) || []).filter((l) => l && typeof l.url === 'string'); } catch (e) { owner.log(e); }
      const remoteTitle = new Map();   // page id -> the first remote link's title
      for (const l of remote) {
        const hit = parsePageUrl(l.url, site);
        if (hit && !remoteTitle.has(hit.pageId) && l.title && l.title !== l.url) remoteTitle.set(hit.pageId, l.title);
      }
      const found = [];   // { url, id, title }
      const seen = new Set();
      const add = (url) => {
        const hit = parsePageUrl(url, site);
        if (!hit || seen.has(hit.pageId)) return;
        seen.add(hit.pageId);
        found.push({ url, id: hit.pageId, title: remoteTitle.get(hit.pageId) || null });
      };
      for (const adf of [issue.description, ...comments.map((c) => c.body)]) for (const u of confluenceLinksIn(adf, site)) add(u);
      for (const l of remote) add(l.url);
      const untitled = found.filter((f) => !f.title).map((f) => f.id);
      if (untitled.length && o.confluence) {
        try {
          const titles = await o.confluence.titles(untitled);
          for (const f of found) if (!f.title && titles && titles.get(f.id)) f.title = titles.get(f.id);
        } catch (e) { if (!(e && e.name === 'SignInNeeded' && e.reason === CONFLUENCE_WAIT)) owner.log(e); }
      }
      return found.map((f) => ({ url: f.url, title: f.title || f.url }));
    },
    /** Writes what fetchTicket returned to ~/.cache/agentic-works/copies/jira/issues/<KEY>.jira; the file, or null with agent files off. */
    mirrorTicket(got) { return o.mirror.write(got.issue, got.comments, got.total, got.chain, got.pages); },
    viewChanged(tab) {
      const active = !!tab.panel.active, became = active && !tab.active;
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
      if (tabs.get(tab.key) === tab) { tabs.delete(tab.key); saved.closed(tab.key); }
      if (owner.front === tab) { owner.front = null; owner.frontChanged(); }
      if (!(o.keepFile && o.keepFile(tab.key))) o.mirror.closed(tab.key);
    },
  };

  function toFront(tab) {
    tab.toldUnfocused = false;
    owner.markSeen(tab.key);
    const file = o.mirror.pathFor(tab.key);
    if (file) o.mirror.setCurrent(file);
  }

  const media = () => vscode.Uri.joinPath(extensionUri, 'media');

  // the document's title is the ticket's key: the tab's label names only the kind, so this is where a tab says which
  // ticket it holds (the tests find a tab by it; nothing on screen shows it)
  function html(webview, key, title) {
    const nonce = crypto.randomBytes(16).toString('base64');
    const src = (f) => webview.asWebviewUri(vscode.Uri.joinPath(media(), f));
    const csp = webview.cspSource;
    const scripts = PAGE_SOURCES.map((s) => `<script nonce="${nonce}">${s}</script>`).join('') + ['prosemirror.js', 'adfPm.js', 'ticketEditor.js', 'pictures.js', 'keptPage.js', 'ticket.js'].map((f) => `<script nonce="${nonce}" src="${src(f)}"></script>`).join('');
    return `<!doctype html><html><head><meta charset="utf-8"><title>${String(key).replace(/[^A-Za-z0-9_-]/g, '')}</title>
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src ${csp}; img-src ${csp} data:; font-src ${csp}; script-src 'nonce-${nonce}';">
<link rel="stylesheet" href="${src('ticket.css')}"></head><body ${items.attributes(title)} data-key="${attr(key)}">${scripts}</body></html>`;
  }

  /** A panel becomes the ticket's tab, by its own title. */
  function attach(panel, key, title) {
    panel.webview.options = { enableScripts: true, localResourceRoots: [media()] };
    const tab = new TicketTab(owner, key, panel, title);
    tabs.set(key, tab);
    owner.front = tab;
    owner.frontChanged();
    panel.webview.html = html(panel.webview, key, title);
    return tab;
  }

  /** A click: the ticket's tab opens, or comes to the front. */
  function open(key) {
    const had = tabs.has(key), tab = items.open(key, key);
    if (!had) tab.picked = true;
  }

  // the open tabs, for a host that switches jay off and on again in one window (Agentic Works)
  const saved = createSavedTabs({ state: o.workspaceState, key: 'jay.openTickets.v1', viewType: VIEW_TYPE, tabGroups: vscode.window.tabGroups, graceMs: o.restoreGraceMs, handOverMs: o.handOverMs });
  // The page kept which ticket it showed, and what he had typed in it.
  const items = createItemTabs({
    vscode, viewType: VIEW_TYPE, kind: TAB_LABEL, media, roots: () => [media()], tabs, saved,
    // the Activity Bar's two chevrons, in each kind of theme's colour (a tab's icon isn't recoloured for the theme)
    icon: () => ({ light: vscode.Uri.joinPath(media(), 'ticket-tab-light.svg'), dark: vscode.Uri.joinPath(media(), 'ticket-tab-dark.svg') }),
    attach: (panel, { id }, title) => attach(panel, id, title),
    itemIn: (state) => { const key = String(state && state.key); return KEY_RE.test(key) ? { id: key, data: key } : null; },
    draftIn: ({ title, desc, edits, comment }) => !!(title || desc || edits || comment),
    stateOf: ({ id }) => ({ key: id }),
    refused: o.signedOut, canRead: o.canRead,
  });
  const registration = vscode.window.registerWebviewPanelSerializer(VIEW_TYPE, {
    async deserializeWebviewPanel(panel, state) { items.restore(panel, state); },
  });
  const focusSub = vscode.window.onDidChangeWindowState(() => {
    const tab = owner.front;
    if (owner.isFocused() && tab && tab.loaded && tab.panel.active) toFront(tab);
  });
  const why = createWhy(owner.log, 'jay.activeIssueFile');
  function noFile(reason) {
    if (tabs.size) why(`${reason} (${tabs.size} ticket tab${tabs.size === 1 ? '' : 's'} open)`);
    return null;
  }

  return {
    open,
    /** Fetches and mirrors a ticket without a tab (the Atlassian view's clicks): { issue, comments, total, chain, file }. */
    async loadAndMirror(key) { const got = await owner.fetchTicket(key); return { ...got, file: owner.mirrorTicket(got) }; },
    /** Whether jay has a tab open for key. */
    has: (key) => tabs.has(key),
    async refreshVisible() {
      for (const tab of [...tabs.values()]) {
        if (!tab.panel.visible) continue;
        // offline and throttling go back to the tab poller, which backs off; the rest is logged
        try { await tab.refresh(); } catch (e) { if (e && (e.name === 'Offline' || e.status === 429 || e.status === 503)) throw e; owner.log(e); }
      }
    },
    /** The file of the jay tab most recently in front in this window, while it is open and on screen. */
    frontFile() {
      const t = owner.front;
      if (!t || t.disposed) return noFile('no ticket tab in front');
      if (!t.loaded) return noFile(`${t.key} is not loaded yet`);
      if (!t.panel.visible) return noFile(`${t.key} is not visible`);
      const file = o.mirror.pathFor(t.key);
      if (!file) return noFile(`${t.key} has no mirror file`);
      why(null);
      return file;
    },
    /** Null for the agent, logged once per reason while a ticket tab is open (jay.activeIssueFile with agent files off). */
    noFile,
    /** There is a sign-in: loads the tabs that were waiting for one; and the pictures the last one was refused may be asked for. */
    resumeWaiting() { owner.rest.until = 0; for (const tab of [...tabs.values()]) if (tab.waiting && !tab.disposed) tab.show(); },
    /** Sign Out: every tab closes and is forgotten, one VS Code brought back and hasn't shown too. */
    disposeAll() { items.dropAll(); },
    /** At activate: the tabs from before that VS Code does not bring back. */
    restoreSaved() { items.start(); },
    /** Switched off with the window open: the tabs close and are kept. */
    switchOff() { saved.switchOff(() => items.closeAll()); },
    /** The window is closing: the tabs are left to VS Code, and kept. */
    windowClosing() { saved.windowClosing(); },
    dispose() { items.callOff(); chatIcon.dispose(); registration.dispose(); focusSub.dispose(); saved.dispose(); },
  };
}

module.exports = { createTickets, VIEW_TYPE, KEY_RE, NO_LINKS, PAGE_SOURCES };
