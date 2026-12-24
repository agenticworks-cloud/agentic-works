'use strict';
// The thread tabs: one webview panel for each email thread, read from the mailbox when it opens and again after every
// check, kept in workspaceState so that tabs come back (savedTabs.js). The page (media/thread.js) draws what is posted
// here; bodies, names and subjects are other people's words, so nothing here turns them into markup, and a link opens
// only when it is https. An email is shown as it's written (note 320): its HTML is made a tree here, in a worker
// (htmlTreeWorker.js), and the page builds the email from that tree with only what can't run or load
// (media/emailHtml.js), parsing nothing; its pictures come from here as data, those sent with it from the mailbox, those
// on the web after his Show pictures (pictures.js); a junk email's never, and it shows as text. The reply
// box under the messages sends through reply.js. Ask (ask.js) opens the thread's Claude chat through the Agents part,
// from the footer and from a message.
//
// A reply is never posted twice, in one window or in several on one store folder (note 320). Each thread has one record
// of its reply in the store, changed only under its lock (store.update): `pendingId` names the reply (the page's id for
// its Send, kept across Retries), `attempt` counts its POSTs, `triedAt` is when the latest left or turned unclear, and
// `settled` ('sent' | 'refused') says how it ended, for 10 minutes. Every POST follows a won update that made the record
// or moved it on from the very attempt its try knew, and leaves only once its try has renewed triedAt with the attempt
// still its own; an unclear attempt is replaced only after a look begun 2 minutes after its triedAt found nothing. A tab
// never guesses: after every look, and on every store change, it answers from the record, and with no sign-in it keeps
// what it shows.
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const vscode = require('vscode');
const { cleanSubject, fromHim } = require('./rules');
const { dayClock } = require('./time');
const { segments } = require('./text');
const { replyTarget, recipients, replyLine, createReplier, LOOK_FOR_MS, COULD_NOT_CHECK } = require('./reply');
const { sameText } = require('./html');
const { dataUri, webPicturesOf, cidsOf, fetchWebPicture, createLimit } = require('./pictures');
const { HTML_MOST } = require('./mail');
const { htmlTreeOf, stopHtmlTrees, DEADLINE_MS } = require('./htmlTreeWorker');
const ask = require('./ask');
const { NO_RULES, askJira, sameRules, openThroughJira, openKey } = require('./jiraLinks');

// the page's rules for a link to the Jira part (note 411), written into it before its own scripts
const LINKS_SOURCE = fs.readFileSync(path.join(__dirname, 'jiraLinks.js'), 'utf8');

const VIEW_TYPE = 'pigeon.thread';
const UNCLEAR = 'Not sent: an earlier reply on this thread is still unclear.';
const GONE = 'Not sent: that email is no longer in this thread.';
const DELETED = 'Not sent: that email was deleted.';
const MARKS = { deleted: 'Deleted', junk: 'Junk' };
/** What the page is shown of an email's text; a junk email's links are text only, so none is a click away. */
const pageSegments = (m) => {
  const parts = segments(m.uniqueBody && m.uniqueBody.content);
  return m.folder === 'junk' ? parts.map((s) => (typeof s === 'string' ? s : s.text)) : parts;
};
const CHAT_TRIES = 12;   // looks for the Agents part's command, after the first: every 5 s, a minute in all
// A reply's step that finds its lock held tries again this many times, this far apart: another window holds it only for
// a moment. The wait blocks (the step is synchronous, and its callers rely on it), at most 100 ms, and only while held.
const LOCK_TRIES = 5;
const LOCK_APART_MS = 20;
const blockFor = (ms) => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);
const TAB_TITLE = 'Email';   // one tab per kind, so the tab's label names the kind; the page's header shows the subject
const HTML_MAX = 1024 * 1024;   // an email whose HTML is longer shows as text
const showsAsHtml = (h) => typeof h === 'string' && h.length <= HTML_MAX;
// the most a post's trees may come to as JSON: VS Code makes a post's JSON on the host's thread, in time that grows with
// it (382 MB took 1.75 s), and throws past half a gigabyte; the older emails' trees past it aren't sent (_postable)
const POST_MOST = 64 * 1024 * 1024;
// and the most they may cost the tab to copy, in characters' worth: VS Code's webview frame takes the post and gives the
// page a copy of it, on the tab's thread, before the page's read begins, in time that grows with the arrays and strings
// in it more than with its characters. A tree's JSON characters count one each, its arrays 120 and its strings 17
// (htmlTree's arrays and strings), as the tab's copy takes: 128 million is about 0.2 s, six reports of 12,000 rows. A
// tree goes to the page once (_postView), and those past it aren't sent (_postable)
const COPY_MOST = 128e6;
const ARRAY_COPY = 120;
const STRING_COPY = 17;
// a read goes through its emails' HTML for as long as the worker gives one tree at most, its first tree that long and
// each after it what's left: the emails it hasn't reached by then, or whose tree that cut short (or the worker's wait
// for other reads' trees), show as text till the next read; and a read that overtakes another has what's left of that
// one's time. So a thread shows in 2 s whatever its emails' HTML, and whatever else is read (note 320)
const READ_MS = DEADLINE_MS;
/** Why an email's HTML has no tree, as the log says it (htmlTree's `over`): the email shows as text. */
const noTree = (over) => (over === 'time' ? `An email's HTML took too long to go through (over ${DEADLINE_MS / 1000} s): it shows as text`
  : typeof over === 'string' && over !== 'failed' ? `An email's HTML is too big to show as written (${over}): it shows as text`
    : "An email's HTML couldn't be gone through: it shows as text");
// why the page shows an email as text, its layout costing Chromium too long (emailHtml.js's over), as the log says it;
// a word the host doesn't know isn't logged
const TOO_LONG = new Map([['rtl', 'its right-to-left lines'], ['boxes', 'its boxes'], ['painted', 'its rounded or see-through boxes'],
  ['inline', 'its nested inline elements'], ['inline-blocks', 'its nested inline-blocks'],
  ['isolates', 'its words set apart for their direction'], ['underlines', 'its underlined or struck-through words'],
  ['quotes', 'its quotations'], ['numbers', 'its numbered list items'], ['small-caps', 'its small capitals'], ['words', 'its words']]);
/** Text for a page's attribute, in double quotes. */
const attr = (s) => String(s).replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');
// web pictures, after Show pictures: so many fetched at a time for all the tabs, and for one tab so many addresses and
// so much of their data URIs, past which the rest are answered as failed
const WEB_AT_ONCE = 4;
const WEB_TAB_MOST = 300;
const WEB_TAB_BYTES = 50 * 1024 * 1024;
const isHttps = (url) => typeof url === 'string' && /^https:\/\//i.test(url);
const nameOf = (r) => (r && r.emailAddress && (r.emailAddress.name || r.emailAddress.address)) || '';
const namesOf = (list) => (Array.isArray(list) ? list : []).map(nameOf).filter(Boolean);

/** A reply's record as read from the store, or null when it isn't one. A record from before attempts were counted is
 *  its first attempt, tried when it started. */
function asRecord(p) {
  if (!p || typeof p !== 'object' || typeof p.text !== 'string' || typeof p.answering !== 'string' || typeof p.all !== 'boolean'
    || typeof p.startedAt !== 'number' || typeof p.pendingId !== 'string' || !p.pendingId) return null;
  return Object.assign({}, p, {
    attempt: Number.isInteger(p.attempt) && p.attempt > 0 ? p.attempt : 1,
    triedAt: typeof p.triedAt === 'number' ? p.triedAt : p.startedAt,
  });
}

/** The Send a page kept across a reload, as it reports it with `ready`: { pendingId, text, at }, or null. */
function outOf(o) {
  if (!o || typeof o !== 'object' || typeof o.pendingId !== 'string' || !o.pendingId || typeof o.text !== 'string' || !o.text.trim()
    || typeof o.at !== 'number' || !isFinite(o.at)) return null;
  return { pendingId: o.pendingId, text: o.text, at: o.at };
}

/** Whether what a page kept across a reload has an unsent draft in it, as the page will say once it has loaded. */
const draftIn = (state) => !outOf(state.out) && typeof state.draft === 'string' && state.draft.trim() !== '';

class Threads {
  /**
   * @param o.extensionUri  the part's folder: the page is in its media folder
   * @param o.now()         the clock, for the day of each message
   * @param o.signIn()      the current sign-in's { mail, addresses() } (addresses: a promise of his own), or null
   * @param o.store()       the store of records, or null before the first sign-in
   * @param o.account()     the account whose mailbox the folder keeps (account.json), or null: each page keeps it
   * @param o.saved         the open tabs, kept (savedTabs.js); optional
   * @param o.onCleared()   a thread was cleared in a tab: the list shows it
   * @param o.copies        the plain-text copies agents read (copies.js); optional
   * @param o.frontChanged() the thread in front, or its copy, changed: the Agents part asks again; optional
   * @param o.chatEveryMs   the wait between looks for the Agents part's command; optional, 5 s
   * @param o.sleep(ms)     the wait between looks for a reply, for tests; optional
   * @param o.serial        the mailbox's queue (serial.js): its reads go one after another; optional
   * @param o.fetchWeb      the fetch of a web picture, for tests; optional, the global fetch
   * @param o.treeWorker    the worker the emails' trees are made in (htmlTreeWorker's treeWorker), for tests; optional,
   *                        Email's own
   * @param o.htmlTree(html) an email's tree, for tests; optional, made in the worker (htmlTreeWorker.js)
   * @param o.readClock()   the clock a read's time is told by, in ms, for tests; optional, performance.now
   * @param o.tldrOf(conversationId) the thread's TL;DR made ahead (note 630), or null: Ask sends it; optional
   * @param o.log(line)
   */
  constructor(o) {
    Object.assign(this, o);
    if (!this.treeWorker) this.treeWorker = { htmlTreeOf, stopHtmlTrees };   // Email's own
    this.tabs = new Map();   // conversationId -> tab
    this.coming = new Map();   // panel -> its title: the new tabs on their way to a left one's place (bringBack)
    this.frontTab = null;
    this.linkRules = NO_RULES;   // the Jira part's: refreshLinkRules asks
    this._webLimit = createLimit(WEB_AT_ONCE);   // the web pictures being fetched, for all the tabs
    this._faceV = 0;       // bumped when a photo arrives: the src then differs, so the page loads the replaced file again
    this._faceTimer = null;
    // a photo arrived: each open thread is posted again with the new srcs (photos come in bursts: one post for them)
    this._offFaces = this.faces ? this.faces.onChanged(() => {
      this._faceV++;
      if (this._faceTimer) return;
      this._faceTimer = setTimeout(() => { this._faceTimer = null; this._repostFaces(); }, this.faceRepaintMs === undefined ? 100 : this.faceRepaintMs);
    }) : null;
  }

  /** What stops the photo re-posts, and the worker that makes the emails' trees; a tab on its way to a left one's place
   *  goes, if the extensions' process lives long enough: else it stays, empty, in front of the left one (note 320). */
  dispose() {
    this._callOff();
    if (this._offFaces) { const o = this._offFaces; this._offFaces = null; (o.dispose || o)(); }
    if (this._faceTimer) { clearTimeout(this._faceTimer); this._faceTimer = null; }
    this.treeWorker.stopHtmlTrees();
  }

  /** Asks the Jira part which links are its (jay.linkRules); when the answer changed, keeps it and tells every open tab.
   *  Without the part there are no rules, and no link is taken. */
  async refreshLinkRules() {
    const next = await askJira(vscode);
    if (sameRules(next, this.linkRules)) return;
    this.linkRules = next;
    for (const tab of this.tabs.values()) this._post(tab, { type: 'linkRules', rules: next });
  }

  /** The webview may read the media folder and, for the photos, the cache folder. */
  _roots() { return this.photosDir ? [this._media(), vscode.Uri.file(this.photosDir)] : [this._media()]; }

  /** A person's photo as the page can load it: the faces' file as a webview resource, its query changing when a photo
   *  arrives (the file is replaced at the same path). */
  _faceSrc(tab, r) {
    if (!this.faces) return undefined;
    const a = r && r.emailAddress;
    const uri = vscode.Uri.file(this.faces.uriFor((a && a.address) || '', nameOf(r)));
    return String(tab.panel.webview.asWebviewUri(this._faceV ? uri.with({ query: `v=${this._faceV}` }) : uri));
  }

  /** The faces of a message: its sender's and each To and CC person's, in the order of the names the page shows. */
  _facesOf(tab, m) {
    if (!this.faces) return {};
    const of = (list) => (Array.isArray(list) ? list : []).filter(nameOf).map((r) => this._faceSrc(tab, r));
    return { fromFace: nameOf(m.from) ? this._faceSrc(tab, m.from) : undefined, toFaces: of(m.toRecipients), ccFaces: of(m.ccRecipients) };
  }

  _repostFaces() {
    for (const tab of this.tabs.values()) {
      if (!tab.view || !tab.thread) continue;
      const byId = new Map(tab.thread.messages.map((m) => [m.id, m]));
      tab.view = { ...tab.view, messages: tab.view.messages.map((v) => ({ ...v, ...this._facesOf(tab, byId.get(v.id) || {}) })) };
      this._postView(tab);
    }
  }

  // One thread tab at a time: opening another closes the ones with no unsent work, so tabs don't pile up. A tab whose
  // page has a typed, unsent draft (tab.dirty, reported by the page) stays, so nothing half-written is thrown away.
  // Those with no page here (brought back after a reload and not shown yet, or left as the extensions restarted) go too,
  // but those with a draft, and none while an open tab has one: `others`, listed before the new tab opens (savedTabs.js).
  // They go once a page has said which have unsent text (_unsent).
  _closeOthers(keep, others) {
    this._callOff();
    for (const tab of [...this.tabs.values()]) if (tab.id !== keep && !tab.dirty && !tab.closed) tab.panel.dispose();
    if (this.saved) this.saved.closeWaiting((id) => this.tabs.has(id), others);
  }

  /** The new tabs on their way to a left one's place go. That one is still there, to come back as he turns to it. */
  _callOff() { for (const panel of [...this.coming.keys()]) panel.dispose(); }

  /** A page's word on whose pages hold unsent text, by their tabs' titles, his typing since the extensions restarted too. */
  _unsent(titles) { if (this.saved) this.saved.closeLeaving(Array.isArray(titles) ? titles : [], this.openTitles()); }

  /** The own titles (savedTabs.js ownTitle) of the tabs with a page here, and of those on their way to a left one's place. */
  openTitles() { return [...[...this.tabs.values()].map((tab) => tab.title), ...this.coming.values()]; }

  /** A title of its own for a tab; `label`: of one VS Code brought back. */
  _title(label) { return this.saved ? this.saved.ownTitle(TAB_TITLE, this.openTitles(), label) : TAB_TITLE; }
  _label(title, drafted) { return this.saved ? this.saved.label(title, drafted) : title; }

  _panel(title, where) {
    return vscode.window.createWebviewPanel(VIEW_TYPE, title, where,
      { enableScripts: true, retainContextWhenHidden: true, localResourceRoots: this._roots() });
  }

  /** The tab's page has a typed, unsent draft, or no longer has one: its label tells, for after a reload. */
  _drafted(tab, on) {
    tab.dirty = on;
    tab.panel.title = this._label(tab.title, on);
    if (this.saved) this.saved.dirtied(tab.id, on);
  }

  /** `preserveFocus`: a tab opened again from the saved list, not by the user. */
  open(conversationId, { preserveFocus = false } = {}) {
    const tab = this.tabs.get(conversationId);
    const others = this.saved && this.saved.others(tab && tab.panel);
    if (tab) {
      tab.panel.reveal();
      if (!preserveFocus) { this._closeOthers(conversationId, others); this._post(tab, { type: 'typed' }); }   // a new page says so as it loads
      return tab;
    }
    const where = preserveFocus ? { viewColumn: vscode.ViewColumn.Active, preserveFocus: true } : vscode.ViewColumn.Active;
    const title = this._title();
    const attached = this._attach(this._panel(title, where), conversationId, title);
    if (!preserveFocus) this._closeOthers(conversationId, others);
    return attached;
  }

  /** VS Code brings back a tab after a reload, as it is shown: the page kept which thread it was, in whose mailbox, and
   *  what he had typed. Or a new tab takes the place of one left as the extensions restarted, `label` that one's
   *  (bringBack): false when that one stays, its thread not known, or with a draft while the tab he opened its thread in
   *  again has one too. */
  restore(panel, state, label = panel.title) {
    const id = state && state.conversationId;
    if (typeof id !== 'string' || !id) { panel.dispose(); return false; }
    // he may have opened the thread again from the list before he showed this tab: one tab stays, the one with a draft;
    // the other when neither has one, or both (what he typed last is there)
    const open = this.tabs.get(id), drafted = draftIn(state) || this._unheard(id, outOf(state.out));
    if (this.saved) this.saved.pageBack(id, label, drafted);
    if (open && (open.dirty || !drafted)) { panel.dispose(); return !drafted; }
    // a page of a mailbox the folder no longer keeps (signed out, or another account, since; or saved before pages kept
    // theirs) would show that mailbox's mail: it closes and is forgotten
    const now = this._account();
    if (!now || state.account !== now) {
      panel.dispose();
      if (this.saved && !open) this.saved.closed(id);
      return true;
    }
    if (open) open.panel.dispose();
    this._attach(panel, id, this._title(panel.title), drafted);
    return true;
  }

  /** Whether the Send a page kept isn't on record: nobody heard one pressed since the extensions restarted, so its text
   *  is in that page alone, until the page has the answer (_answerOut) and says whether it holds a draft. */
  _unheard(id, out) {
    if (!out) return false;
    const store = this.store(), r = store && this._record(store, id);
    return !r || r.pendingId !== out.pendingId;
  }

  /**
   * A tab left as the extensions restarted (savedTabs.js restore's r.back): its page is still in it, heard by nobody,
   * and VS Code won't give it to Email again. A new tab opens in its column, whose first page (media/threadBack.js)
   * reads what the left one's wrote down in the window, his typing since too; with nothing there, it is the thread the
   * saved list has for it. It then becomes that thread's tab, and the left one closes. With neither, the new one goes,
   * and the left one stays as it is.
   * @returns the new tab's title; null with no sign-in, which its thread is read with: the left one stays till there is
   */
  bringBack(left) {
    if (!this.signIn()) return null;
    const title = this._title(), panel = this._panel(title, { viewColumn: left.viewColumn, preserveFocus: true });
    this.coming.set(panel, title);
    panel.onDidDispose(() => { if (this.coming.delete(panel)) left.again(); });
    const sub = panel.webview.onDidReceiveMessage(({ state }) => {   // its one word
      sub.dispose(); this.coming.delete(panel);
      const was = state || (left.id && { conversationId: left.id, account: this._account() });
      if (!left.there()) panel.dispose(); else if (this.restore(panel, was, left.label)) left.close();
    });
    panel.webview.html = this._firstHtml(panel.webview, left.title);
    return title;
  }

  /** After each check: every open tab reads its thread again (a tab that never read it tries again). */
  async refresh() {
    // with a serial each read's calls to the mailbox take their turns in its queue, with the other reads' and the
    // check's, so a check never has many in flight; what a read makes of what it read (its emails' trees) is outside it
    await Promise.all([...this.tabs.values()].map((tab) => this._read(tab, this.serial)));
  }

  /** The store changed (a clear or a reply in another window, a check): each tab shows whether its thread still counts,
   *  and answers from its reply's record. */
  recount() {
    this._showCounting();
    for (const tab of this.tabs.values()) this._bg(this._fromRecord(tab));
  }

  /** The mailbox they showed is no longer this window's (Sign Out, another account): every tab closes and is forgotten,
   *  so none comes back after a reload or a switch-on; those VS Code brought back but hasn't shown, with no page yet, too. */
  dropAll() {
    this._callOff();
    for (const tab of [...this.tabs.values()]) {
      if (this.saved) this.saved.closed(tab.id);
      tab.panel.dispose();
    }
    if (this.saved) this.saved.forgetAll();
  }

  closeAll() {
    this._callOff();
    for (const tab of [...this.tabs.values()]) tab.panel.dispose();
  }

  /** The copy of the thread in front, while its tab is on screen; null when there is none (or copies are off). */
  activeFile() {
    const tab = this.frontTab;
    if (!this.copies || !tab || this.tabs.get(tab.id) !== tab || !tab.panel.visible) return null;
    return this.copies.pathFor(tab.id);
  }

  /** Every thread read is written anew. Copies were switched on again: the one in front is current again. With
   *  `front: false` (a TL;DR came, changed or went, note 630), no thread was brought to the front: current.email is
   *  written again only while it shows that thread, with its time line, as at any write. */
  recopy({ front = true } = {}) {
    for (const tab of this.tabs.values()) {
      if (!tab.thread) continue;
      if (front && tab === this.frontTab && tab.panel.active) tab.toFront = true;
      this._copy(tab);
    }
  }

  /** Writes the tab's thread as a copy, and makes it current.email when the tab was just brought to the front. A failed
   *  write is logged and changes nothing else: the tab shows its thread all the same. */
  _copy(tab) {
    if (!this.copies || !tab.thread) return;
    try {
      const file = this.copies.write(tab.thread);
      if (file && tab.toFront && tab.panel.active) { this.copies.setCurrent(file); tab.toFront = false; }
    } catch (e) { this.log(`Writing a copy of a thread failed: ${(e && e.name) || 'Error'}: ${(e && e.message) || e}`); }
    if (this.frontTab === tab && this.frontChanged) this.frontChanged();
  }

  _media() { return vscode.Uri.joinPath(this.extensionUri, 'media'); }

  _account() { return (this.account && this.account()) || null; }

  /** A panel becomes the thread's tab, by its own title; `drafted`: its page, back after a reload, kept a draft, and has
   *  yet to load and say so. */
  _attach(panel, id, title, drafted = false) {
    // headers: read once for each message; noBaseline: a reply was just sent, so the next read doesn't call its target
    // newer. The reply: `reply` is the one this tab's box is about (its own, or one it follows), `status` the last word
    // its page had about it, `asks` the page's Sends and Retries not yet posted or on record, `look` and `posting` the
    // look and the POST in progress, `owed` what it couldn't do without a sign-in, `outs` the Sends its page kept that
    // were answered aside, while the tab followed another reply, and offer a Retry
    const tab = {
      id, panel, title, view: null, thread: null, reads: 0, mine: new Set(), headers: new Map(), noBaseline: false,
      reply: null, status: null, asks: new Set(), look: null, posting: null, owed: null, outs: new Map(), closed: false,
      dirty: false,   // the page has a typed, unsent draft: one-tab-per-kind keeps it open (a sent/failed reply is on record)
      chat: false, chatTimer: null, chatTries: 0,   // whether the Agents part's command is there; the watch for it
      active: panel.active, toFront: panel.active,   // brought to the front, and its copy not yet made current.email
      trees: null, due: null,   // what stops its newest read's trees; when a read going through its HTML shows it by
      sent: new Map(),   // id -> the key of the tree its page was sent for it, since the page was loaded (_postView)
      leftOut: 0,   // the emails whose trees the last read's view couldn't carry, as the log last said (_postable)
    };
    this.tabs.set(id, tab);
    if (this.saved) this.saved.opened(id, { conversationId: id }, title);
    this._drafted(tab, drafted);   // the label too: VS Code brings a panel back with its last one, once a subject
    panel.webview.options = { enableScripts: true, localResourceRoots: this._roots() };
    panel.webview.html = this._html(panel.webview, title);
    panel.webview.onDidReceiveMessage((m) => this._receive(tab, m));
    panel.onDidChangeViewState(() => {
      const was = tab.active;
      tab.active = panel.active;
      if (!panel.active) return;
      if (!was) this._bg(this.refreshLinkRules());   // a tab coming to the front asks the Jira part again
      this.frontTab = tab;
      if (!was) { tab.toFront = true; this._copy(tab); }   // a thread not yet read is copied when it has been
    });
    panel.onDidDispose(() => {
      tab.closed = true;   // its looks end; a POST in flight still settles the record
      if (tab.trees) tab.trees.abort();   // the tree its read is making is stopped
      clearInterval(tab.chatTimer); tab.chatTimer = null;
      this.tabs.delete(id);
      // the copy goes with its last tab, in any window; never let a failure here keep the rest from running
      try { if (this.copies && this.copies.closed) this.copies.closed(id); } catch (e) { this.log(`Closing a thread's copy failed: ${(e && e.message) || e}`); }
      if (this.saved) this.saved.closed(id);
      if (this.frontTab === tab) this.frontTab = null;
    });
    this.frontTab = tab;
    return tab;
  }

  /** The first page of a tab on its way to the place of the one titled `was` (bringBack). */
  _firstHtml(webview, was) {
    const nonce = crypto.randomBytes(16).toString('base64');
    const js = webview.asWebviewUri(vscode.Uri.joinPath(this._media(), 'threadBack.js'));
    return `<!doctype html><html><head><meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'nonce-${nonce}';"></head><body data-was="${attr(was)}"><script nonce="${nonce}" src="${js}"></script></body></html>`;
  }

  /** The thread's page; `title`: its tab's own, under which it writes down what it holds. */
  _html(webview, title) {
    const nonce = crypto.randomBytes(16).toString('base64');
    const media = this._media();
    const css = webview.asWebviewUri(vscode.Uri.joinPath(media, 'thread.css'));
    const js = webview.asWebviewUri(vscode.Uri.joinPath(media, 'thread.js'));
    // an email's box: its cleaner, before the page, and its stylesheet, which the page puts inside the box: named, and
    // as its text, of which the page makes one stylesheet that is there before Chromium lays a box out (a stylesheet
    // linked in the box comes after, and the box is all laid out again then: twice the time, note 320)
    const emailJs = webview.asWebviewUri(vscode.Uri.joinPath(media, 'emailHtml.js'));
    const emailCss = webview.asWebviewUri(vscode.Uri.joinPath(media, 'emailHtml.css'));
    let emailStyle = '';
    try { emailStyle = fs.readFileSync(vscode.Uri.joinPath(media, 'emailHtml.css').fsPath, 'utf8'); } catch (e) {
      this.log(`Reading the email box's stylesheet failed: ${(e && e.message) || e}`);
    }
    const csp = webview.cspSource;
    // a picture is the webview's own (a photo) or data the host gave (an email's): nothing is loaded from the web
    return `<!doctype html><html><head><meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src ${csp}; img-src ${csp} data:; script-src 'nonce-${nonce}';">
<link rel="stylesheet" href="${css}"></head><body data-tab="${attr(title)}" data-here="${attr(this.saved ? this.saved.here : '')}" data-email-css="${emailCss}" data-email-style="${attr(emailStyle)}"><script nonce="${nonce}">${LINKS_SOURCE}</script><script nonce="${nonce}" src="${emailJs}"></script><script nonce="${nonce}" src="${js}"></script></body></html>`;
  }

  _receive(tab, m) {
    if (!m) return;
    if (m.type === 'typed') { this._unsent(m.typed); return; }
    if (m.type === 'ready') {
      this._unsent(m.typed);
      tab.sent = new Map();   // a page loaded again has none of the trees
      if (tab.view) this._postView(tab); else this._read(tab);
      this._ready(tab, outOf(m.out));
      this._bg(this._lookForChat(tab));
      if (this.linkRules !== NO_RULES) this._post(tab, { type: 'linkRules', rules: this.linkRules });   // none to tell before
      return;
    }
    if (m.type === 'dirty') { this._drafted(tab, !!m.on); return; }
    if (m.type === 'openChat') { this._bg(this._openChat(tab)); return; }
    if (m.type === 'askMessage') { this._bg(this._askMessage(tab, m)); return; }
    if (m.type === 'send') { this._bg(this._send(tab, m)); return; }
    if (m.type === 'retry') { this._bg(this._retry(tab, m)); return; }
    if (m.type === 'openLink') {
      if (!isHttps(m.url)) return;
      // a plain click on a ticket or page of the Jira part's site opens there; any other click, as today
      if (m.plain === true) this._bg(openThroughJira(vscode, m.url, (u) => this._open(u))); else this._open(m.url);
      return;
    }
    if (m.type === 'openTicket') { if (typeof m.key === 'string') this._bg(openKey(vscode, m.key)); return; }
    if (m.type === 'pictures') { this._bg(this._pictures(tab, m)); return; }
    if (m.type === 'webPicture') { this._bg(this._webPicture(tab, m)); return; }
    if (m.type === 'asText') {
      if (TOO_LONG.has(m.why)) this.log(`An email would take too long to lay out as written (${TOO_LONG.get(m.why)}): it shows as text`);
      else if (m.why === 'build') this.log('An email would take the page too long to build as written: it shows as text');
      return;
    }
    if (m.type === 'openOutlook') {
      const newest = tab.thread && tab.thread.messages[tab.thread.messages.length - 1];
      if (newest && isHttps(newest.webLink)) this._open(newest.webLink);
      return;
    }
    if (m.type === 'clear') {
      const store = this.store();
      if (!store) return;
      store.clear(tab.id);
      this.recount();
      if (this.onCleared) this.onCleared();
    }
  }

  _bg(p) { Promise.resolve(p).catch((e) => this.log(e)); }

  /** Tells the page about its reply. The last word is kept for a page that loads while a try runs; the same word twice
   *  is said once. */
  _tell(tab, word) {
    if (tab.closed) return;
    const same = !!tab.status && JSON.stringify(tab.status) === JSON.stringify(word);
    tab.status = word;
    if (!same) this._post(tab, word);
  }

  /**
   * A word about a reply: 'checking', 'sent', or 'failed' (with `retry` true, the page offers Retry for that attempt).
   * `answers`: the page's id for the Send or Retry this answers. checking and a Retry carry the attempt, and when the
   * reply began, so a page that takes up another window's reply keeps the time to look from.
   */
  _word(type, r, answers, extra) {
    const word = Object.assign({ type }, extra, { pendingId: r.pendingId, text: r.text });
    if (answers) word.answers = answers;
    if (type === 'checking' || word.retry === true) Object.assign(word, { attempt: r.attempt, startedAt: r.startedAt });
    return word;
  }
  _retryWord(r, answers, looked) {
    return this._word('failed', r, answers, { error: looked === 'failed' ? COULD_NOT_CHECK : 'Not sent', retry: true });
  }

  /** The replier of the current sign-in. */
  _replier(sign) { return createReplier({ mail: sign.mail, addresses: () => sign.addresses(), now: this.now, sleep: this.sleep }); }

  /** The thread's reply record as it is now, or null; a record that isn't one is removed, under its lock. */
  _record(store, id) {
    let p = null;
    try { p = store.pending(id); } catch (e) { this.log(e); }
    if (!p) return null;
    const r = asRecord(p);
    if (!r) this._update(store, id, (cur) => (cur && !asRecord(cur) ? null : undefined));
    return r;
  }

  /** store.update, tried again while another window holds the lock (R31); { ok: false } when it took no step (the lock
   *  was still held, or the folder can't be written). */
  _update(store, id, fn) {
    try {
      let r = store.update(id, fn);
      for (let i = 0; !r.ok && i < LOCK_TRIES; i++) { blockFor(LOCK_APART_MS); r = store.update(id, fn); }
      if (!r.ok) this.log('The reply record was held by another window: the step was not taken');
      return r;
    } catch (e) {
      this.log(`Writing the reply record failed: ${(e && e.message) || e}`);
      return { ok: false };
    }
  }

  /** Changes the record under its lock while it is still this try's own attempt: the record as changed, else null. */
  _own(store, id, own, change) {
    let next = null;
    const r = this._update(store, id, (cur) => {
      const c = asRecord(cur);
      if (!c || c.settled || c.pendingId !== own.pendingId || c.attempt !== own.attempt) return undefined;
      next = Object.assign({}, c, change(c));
      return next;
    });
    return r.ok ? next : null;
  }

  /** When a look for this reply ends: 2 minutes after its latest attempt, read again at each round. null: the record is
   *  no longer that reply out, or the tab closed, or the sign-in changed. */
  _deadline(tab, store, sign, pendingId) {
    if (tab.closed || this.store() !== store || this.signIn() !== sign) return null;
    const r = this._record(store, tab.id);
    return r && !r.settled && r.pendingId === pendingId ? r.triedAt + LOOK_FOR_MS : null;
  }

  _busyWith(tab, pendingId) {
    return tab.asks.has(pendingId) || (!!tab.look && tab.look.pendingId === pendingId) || (!!tab.posting && tab.posting.pendingId === pendingId);
  }

  _showsRetry(tab, r) {
    const s = tab.status;
    return !!s && s.type === 'failed' && s.retry === true && s.pendingId === r.pendingId && s.attempt === r.attempt;
  }

  /** It can't look now: it does once signed in again (the next read). */
  _owe(tab) { tab.owed = { out: (tab.owed && tab.owed.out) || null }; }

  /** The reply is on the thread: what counted before it no longer does, and its record says so for every window, while
   *  it is still that reply out. */
  _found(store, id, r) {
    try { store.clear(id, { before: new Date(r.startedAt).toISOString() }); } catch (e) { this.log(e); }
    this._update(store, id, (cur) => {
      const c = asRecord(cur);
      return c && !c.settled && c.pendingId === r.pendingId ? Object.assign({}, c, { settled: 'sent', settledAt: this.now() }) : undefined;
    });
    this._showCounting();
    if (this.onCleared) this.onCleared();
  }

  /** The page loaded (a tab opened, or came back): it is told how its reply stands. `out`: the Send it kept. */
  _ready(tab, out) {
    // a try in progress for its reply, or for the Send it kept, answers it when it is done; a kept Send that isn't the
    // reply being tried or followed (its window never wrote it down) is looked for aside, leaving that reply alone
    const busy = (tab.reply && this._busyWith(tab, tab.reply.pendingId)) || (out && this._busyWith(tab, out.pendingId));
    if (busy) {
      if (tab.status) this._post(tab, tab.status);
      if (out && !this._busyWith(tab, out.pendingId)) this._bg(this._lookOut(tab, out));
      return;
    }
    tab.status = null;   // a page that loads again is told afresh
    if (!out) tab.reply = null;
    if (!this.store() || !this.signIn()) { tab.owed = { out }; return; }
    this._bg(out ? this._answerOut(tab, out) : this._fromRecord(tab, { look: true }));
  }

  /**
   * A Send kept by a page while its tab tries or follows another reply: looked for since it was pressed, as a kept Send
   * with no record is (R28), and told to the page alone, so the reply the tab is busy with, and what it last said of
   * it, stay as they are. Found is sent; not found is Not sent with the text kept; can't look offers a Retry, which
   * looks again, aside too.
   */
  async _lookOut(tab, out) {
    const store = this.store(), sign = this.signIn();
    const x = out.pendingId;
    tab.outs.delete(x);
    if (!store || !sign) { tab.owed = { out }; return; }   // it can't look: it does once signed in again
    const reply = { pendingId: x, text: out.text, startedAt: out.at, attempt: 1 };
    let result;
    tab.asks.add(x);
    try {
      this._post(tab, this._word('checking', reply, x));
      result = await this._replier(sign).lookFor({ conversationId: tab.id, text: out.text, since: out.at });
    } finally { tab.asks.delete(x); }
    if (tab.closed) return;
    if (result === 'found') { this._found(store, tab.id, reply); this._post(tab, this._word('sent', reply, x)); return; }
    if (result === 'failed') { tab.outs.set(x, out); this._post(tab, this._retryWord(reply, x, 'failed')); return; }
    this._post(tab, this._word('failed', reply, x, { error: 'Not sent', retry: false }));
  }

  /**
   * A Send kept by a page that loaded again: answered from the record when the record has it. Else (its window never
   * wrote it down, or its record is over, or another reply's) it is looked for since it was pressed: found is sent, not
   * found is Not sent with the text kept, and Send works.
   */
  async _answerOut(tab, out) {
    const store = this.store(), sign = this.signIn();
    const x = out.pendingId;
    const r = this._record(store, tab.id);
    if (r && r.pendingId === x) { tab.reply = r; return this._fromRecord(tab, { answers: x, look: true }); }
    const reply = { pendingId: x, text: out.text, startedAt: out.at, attempt: 1 };
    tab.reply = reply;
    tab.asks.add(x);
    let result;
    try {
      this._tell(tab, this._word('checking', reply, x));
      result = await this._replier(sign).lookFor({ conversationId: tab.id, text: out.text, since: out.at });
    } finally { tab.asks.delete(x); }
    if (result === 'found') { this._found(store, tab.id, reply); tab.reply = null; this._tell(tab, this._word('sent', reply, x)); return; }
    if (result === 'failed') { this._tell(tab, this._retryWord(reply, x, 'failed')); return; }
    tab.reply = null;
    this._tell(tab, this._word('failed', reply, x, { error: 'Not sent', retry: false }));
  }

  /**
   * Answers the page from the reply's record, as it is now. A reply out is followed (looked for while its 2 minutes run,
   * then offered for Retry), and how one ended is told. A reply of this box's that is no longer on record keeps its
   * Retry, which looks for it first.
   * @param o.answers  the page's id for what this answers
   * @param o.looked   how a look for this reply that just ended went ('notFound' | 'failed')
   * @param o.look     the page asked (it loaded, or pressed Send or Retry): a Retry on offer is looked for once more
   */
  _fromRecord(tab, { answers, looked = null, look = false } = {}) {
    const store = this.store();
    if (tab.closed || !store) return undefined;
    const r = this._record(store, tab.id);
    const mine = tab.reply;
    if (!mine) {
      // nothing of its own: a reply out is followed, in every window
      if (!r || r.settled) return undefined;
      if (!this.signIn()) { this._owe(tab); return undefined; }
      return this._follow(tab, store, r, answers);
    }
    if (r && r.pendingId === mine.pendingId) {
      if (r.settled) {
        tab.reply = null;
        this._tell(tab, r.settled === 'sent' ? this._word('sent', r, answers) : this._word('failed', r, answers, { error: r.error || 'Not sent', retry: false }));
        return undefined;
      }
      tab.reply = r;
      if (tab.look && tab.look.pendingId === r.pendingId) { this._tell(tab, this._word('checking', r, answers)); return undefined; }
      if (this._busyWith(tab, r.pendingId)) return undefined;   // its Send or Retry answers when it is done
      if (!this.signIn()) { this._owe(tab); return undefined; }   // it can't look: what the page shows stays
      if (this.now() >= r.triedAt + LOOK_FOR_MS) {
        if (looked) { this._tell(tab, this._retryWord(r, answers, looked)); return undefined; }
        if (!look && this._showsRetry(tab, r)) return undefined;
      }
      return this._follow(tab, store, r, answers);
    }
    // gone (its 10 minutes are over), or another reply has the record: this box keeps it, with a Retry that looks first
    if (this._busyWith(tab, mine.pendingId)) return undefined;
    if (!this.signIn()) { this._owe(tab); return undefined; }
    if (!this._showsRetry(tab, mine)) this._tell(tab, this._retryWord(mine, answers, looked));
    return undefined;
  }

  /** Looks for the reply on the thread while its record's 2 minutes run, then answers from the record. */
  async _follow(tab, store, r, answers) {
    const sign = this.signIn();
    const look = { pendingId: r.pendingId };
    tab.reply = r; tab.look = look;
    this._tell(tab, this._word('checking', r, answers));
    let result = 'failed';
    try {
      result = await this._replier(sign).lookUntil({ conversationId: tab.id, text: r.text, since: r.startedAt },
        () => this._deadline(tab, store, sign, r.pendingId));
    } finally { if (tab.look === look) tab.look = null; }
    if (result === 'found') {
      this._found(store, tab.id, r);
      if (tab.reply && tab.reply.pendingId === r.pendingId) { tab.reply = null; this._tell(tab, this._word('sent', r, answers)); }
      return undefined;
    }
    return this._fromRecord(tab, { answers, looked: result });
  }

  /** What a Send does, decided under the lock against the record as it is (R29): 'post' (it makes the record),
   *  'follow' (that very reply is out), 'sent' (those words went within 10 minutes, and no newer message from another
   *  person is being answered: `answersNewer(record)`), 'look' (another reply is out: one look first), or 'unclear'. */
  _sendStep(cur, id, text, looked, answersNewer) {
    if (cur && cur.pendingId === id) return 'follow';
    if (!cur) return 'post';
    if (cur.settled === 'sent') return sameText(cur.text, text) && !answersNewer(cur) ? 'sent' : 'post';
    if (cur.settled) return 'post';
    if (sameText(cur.text, text)) return 'follow';
    if (!looked) return 'look';
    // another reply out, unclear: replaced only after a look begun 2 minutes after its latest attempt found nothing
    const same = looked.pendingId === cur.pendingId && looked.attempt === cur.attempt;
    return same && looked.result === 'notFound' && looked.at >= cur.triedAt + LOOK_FOR_MS ? 'post' : 'unclear';
  }

  async _send(tab, m) {
    if (typeof m.text !== 'string' || !m.text.trim() || typeof m.answering !== 'string' || !m.answering || typeof m.all !== 'boolean') return;
    const id = typeof m.pendingId === 'string' && m.pendingId ? m.pendingId : crypto.randomUUID();
    if (tab.asks.has(id)) return;   // pressed twice is one press
    const answer = (error) => {
      if (tab.reply && tab.reply.pendingId === id) tab.reply = null;
      this._tell(tab, { type: 'failed', error, retry: false, pendingId: id, answers: id, text: m.text });
    };
    const store = this.store(), sign = this.signIn();
    if (!store || !sign) { answer('Not sent'); return; }
    const target = tab.thread && tab.thread.messages.find((x) => x.id === m.answering);
    // the email the page answered has left the thread since it was shown (deleted, say): nothing is posted to it, and the
    // text stays for him to send again to what the box answers now (R41)
    if (!target) { answer(GONE); return; }
    if (target.folder === 'deleted') { answer(DELETED); return; }
    const all = fromHim(target, tab.mine) ? true : m.all;   // Reply would go to himself
    // the box answers a message from another person that came after a reply began: the same words are a new reply to
    // it, not that reply pressed again (R35); a message of his own, his reply included, never is. Nor is the message
    // that reply answered, which came before it, though Microsoft's time for it reads later while this machine's
    // clock is behind
    const answersNewer = (r) => target.id !== r.answering && !fromHim(target, tab.mine) && Date.parse(target.receivedDateTime) > r.startedAt;
    tab.asks.add(id);
    try {
      let looked = null;   // the one look for another reply that is out: { pendingId, attempt, at, result }
      for (;;) {
        const now = this.now();
        const fresh = { conversationId: tab.id, text: m.text, all, answering: m.answering, pendingId: id, attempt: 1, startedAt: now, triedAt: now };
        let step = null, cur = null;
        // written before the POST, by this Send alone: whatever happens to this window, the reply is known to be out
        const won = this._update(store, tab.id, (stored) => {
          cur = asRecord(stored);
          step = this._sendStep(cur, id, m.text, looked, answersNewer);
          return step === 'post' ? fresh : undefined;
        });
        if (!won.ok) { answer(looked ? UNCLEAR : 'Not sent'); return; }
        if (step === 'post') { tab.asks.delete(id); await this._postRun(tab, store, sign, fresh, id); return; }
        if (step === 'follow') { tab.asks.delete(id); tab.reply = cur; await this._fromRecord(tab, { answers: id, look: true }); return; }
        if (step === 'sent') {
          if (tab.reply && tab.reply.pendingId === cur.pendingId) tab.reply = null;
          this._tell(tab, this._word('sent', cur, id));
          return;
        }
        if (step === 'unclear') { answer(UNCLEAR); return; }
        const at = this.now();
        const result = await this._replier(sign).lookFor({ conversationId: tab.id, text: cur.text, since: cur.startedAt });
        if (result === 'found') this._found(store, tab.id, cur);   // it went: this one is sent after it
        looked = { pendingId: cur.pendingId, attempt: cur.attempt, at, result };
      }
    } finally { tab.asks.delete(id); }
  }

  async _retry(tab, m) {
    if (typeof m.pendingId !== 'string' || !m.pendingId || !Number.isInteger(m.attempt)) return;
    const x = m.pendingId;
    if (tab.asks.has(x)) return;   // pressed twice is one press
    const store = this.store(), sign = this.signIn();
    const r = store ? this._record(store, tab.id) : null;
    // a Send its page kept, answered aside while the tab was busy with another reply: its Retry looks again, aside
    if (tab.outs.has(x) && !(r && r.pendingId === x)) return this._lookOut(tab, tab.outs.get(x));
    const reply = tab.reply && tab.reply.pendingId === x ? tab.reply : r && r.pendingId === x ? r : null;
    if (!reply) { this._post(tab, { type: 'failed', error: 'Not sent', retry: false, pendingId: x, answers: x, text: '' }); return undefined; }
    if (!store || !sign) {
      // it can't look: the Retry stays on offer, and the tab looks once signed in again
      this._owe(tab);
      if (tab.status) this._post(tab, tab.status);
      return undefined;
    }
    tab.reply = reply;
    if (r && r.pendingId === x) {
      // a Retry acts only on the attempt it was offered for; when the record has moved on, the tab follows it
      if (r.settled || r.attempt !== m.attempt || this._busyWith(tab, x)) return this._fromRecord(tab, { answers: x, look: true });
      let next = null, result;
      tab.asks.add(x);
      try {
        this._tell(tab, this._word('checking', r, x));
        const at = this.now();
        result = await this._replier(sign).lookFor({ conversationId: tab.id, text: r.text, since: r.startedAt });
        if (result === 'notFound') {
          // not there, looked for 2 minutes after its latest attempt: the next attempt is this Retry's, if the record is
          // still at the one it was offered for
          const won = this._update(store, tab.id, (cur) => {
            const c = asRecord(cur);
            if (!c || c.settled || c.pendingId !== x || c.attempt !== m.attempt || at < c.triedAt + LOOK_FOR_MS) return undefined;
            next = Object.assign({}, c, { attempt: c.attempt + 1, triedAt: this.now() });
            return next;
          });
          if (!won.ok) next = null;
        }
      } finally { tab.asks.delete(x); }
      if (result === 'found') { this._found(store, tab.id, r); tab.reply = null; this._tell(tab, this._word('sent', r, x)); return undefined; }
      if (next) return this._postRun(tab, store, sign, next, x);
      return this._fromRecord(tab, { answers: x, looked: result, look: true });
    }
    // its record is gone (its 10 minutes are over), or is another reply's: looked for since it began (R28)
    let result;
    tab.asks.add(x);
    try {
      this._tell(tab, this._word('checking', reply, x));
      result = await this._replier(sign).lookFor({ conversationId: tab.id, text: reply.text, since: reply.startedAt });
    } finally { tab.asks.delete(x); }
    if (result === 'found') { this._found(store, tab.id, reply); tab.reply = null; this._tell(tab, this._word('sent', reply, x)); return undefined; }
    if (result === 'failed') { this._tell(tab, this._retryWord(reply, x, 'failed')); return undefined; }
    tab.reply = null;
    // not there: a Send of that text. A reply known only from a page's kept Send has no target here: his to send again
    if (typeof reply.answering !== 'string' || typeof reply.all !== 'boolean') {
      this._tell(tab, this._word('failed', reply, x, { error: 'Not sent', retry: false }));
      return undefined;
    }
    return this._send(tab, { text: reply.text, all: reply.all, answering: reply.answering, pendingId: x });
  }

  /** Posts the attempt this tab has just won in the record, and answers from how it went. */
  async _postRun(tab, store, sign, r, answers) {
    let own = r;   // the attempt this try owns, as last written
    const posting = { pendingId: r.pendingId };
    let look = null;
    let ended = false;   // the send is over: a token that comes after it posts nothing
    tab.reply = r; tab.posting = posting;
    let outcome;
    try {
      outcome = await this._replier(sign).send({
        conversationId: tab.id, answering: r.answering, all: r.all, text: r.text, since: r.startedAt,
        // after a 429 or 503, the second POST is the next attempt, taken only while this try still owns its own
        again: () => {
          const next = this._own(store, tab.id, own, (c) => ({ attempt: c.attempt + 1, triedAt: this.now() }));
          if (next) { own = next; tab.reply = next; }
          return !!next;
        },
        // just before each POST leaves, its token in hand: the attempt's 2 minutes begin now, for every window's look,
        // and it goes only while the attempt is still this try's own (R36)
        beforePost: () => {
          if (ended) return false;
          const next = this._own(store, tab.id, own, () => ({ triedAt: this.now() }));
          if (!next) return false;
          own = next; tab.reply = next;
          return true;
        },
        // the outcome is unknown: its 2 minutes begin now, for every window's look
        onChecking: () => {
          const next = this._own(store, tab.id, own, () => ({ triedAt: this.now() }));
          if (tab.posting === posting) tab.posting = null;
          if (!next) return false;
          own = next; tab.reply = next;
          look = { pendingId: next.pendingId }; tab.look = look;
          this._tell(tab, this._word('checking', next, answers));
          return true;
        },
        deadline: () => this._deadline(tab, store, sign, own.pendingId),
      });
    } catch (e) {
      this.log(`Sending a reply failed: ${(e && e.name) || 'Error'}: ${(e && e.message) || e}`);
      outcome = { ok: false, lost: true };   // how it went is the record's to say
    } finally {
      ended = true;
      if (tab.posting === posting) tab.posting = null;
      if (look && tab.look === look) tab.look = null;
    }
    if (outcome.ok) {
      this._found(store, tab.id, own);
      tab.noBaseline = true;   // the next read starts again: nothing is "newer" than what he just answered
      if (tab.reply && tab.reply.pendingId === own.pendingId) tab.reply = null;
      this._tell(tab, this._word('sent', own, answers));
      return undefined;
    }
    if (!outcome.lost && !outcome.retry) {
      // refused: Microsoft took nothing. Settled by this try alone, while the attempt is still its own
      const settled = this._own(store, tab.id, own, () => ({ settled: 'refused', settledAt: this.now(), error: outcome.error }));
      if (settled) {
        if (tab.reply && tab.reply.pendingId === own.pendingId) tab.reply = null;
        this._tell(tab, this._word('failed', own, answers, { error: outcome.error, retry: false }));
        return undefined;
      }
    }
    const looked = outcome.retry ? (outcome.error === COULD_NOT_CHECK ? 'failed' : 'notFound') : null;
    return this._fromRecord(tab, { answers, looked });
  }

  // ---- Ask: the thread's Claude chat, through the Agents part's perch.openItemChat (note 320) ----

  /** Whether the command is there; once it is, it stays so. */
  async _checkChat(tab) {
    if (!tab.chat) tab.chat = await ask.canOpen(vscode);
    return tab.chat;
  }

  /** The page asks Ask to show when the command is there; if it isn't yet, the Agents part may start after this tab:
   *  look again every few seconds (a dozen times), and tell the page when it is. */
  async _lookForChat(tab) {
    if (await this._checkChat(tab)) { this._post(tab, { type: 'chat', chat: true }); return; }
    this._watchChat(tab);
  }

  _watchChat(tab) {
    if (tab.chat || tab.chatTimer || tab.closed || tab.chatTries >= CHAT_TRIES) return;
    const stop = () => { clearInterval(tab.chatTimer); tab.chatTimer = null; };
    tab.chatTimer = setInterval(async () => {
      tab.chatTries++;   // kept on the tab: a reload of the page does not start a fresh dozen
      if (tab.closed) { stop(); return; }
      if (await this._checkChat(tab)) {
        stop();
        if (!tab.closed) this._post(tab, { type: 'chat', chat: true });
      } else if (tab.chatTries >= CHAT_TRIES) stop();
    }, this.chatEveryMs || 5000);
    if (tab.chatTimer.unref) tab.chatTimer.unref();
  }

  /** The thread's TL;DR (note 630) for Ask, asked at the click: none when it has none, or the TL;DRs are off. */
  _tldrFor(tab) { return this.tldrOf ? this.tldrOf(tab.id) : null; }

  /** The footer's Ask: opens the thread's chat, and says under the footer where it is when it is not here. */
  async _openChat(tab) {
    if (!tab.thread) return;
    const note = await ask.open(vscode, ask.threadSpec(tab.thread, { mine: tab.mine, hide: this.hide, tldr: this._tldrFor(tab) }));
    if (note && !tab.closed) this._post(tab, { type: 'chatNote', text: note });
  }

  /** A message's Ask: the same chat, with a line naming the message in its box, not sent. A chat that can't take the
   *  line (open in another window, or an Agents part from before `fill`): the line goes on the clipboard, and a word
   *  under the message says so, and where the chat is. */
  async _askMessage(tab, m) {
    if (!tab.thread || typeof m.id !== 'string') return;
    const message = tab.thread.messages.find((x) => x.id === m.id);
    if (!message) return;
    const fill = ask.messageLine(message, { mine: fromHim(message, tab.mine), now: this.now() });
    const spec = Object.assign(ask.threadSpec(tab.thread, { mine: tab.mine, hide: this.hide, tldr: this._tldrFor(tab) }), { fill });
    const r = await ask.ask(vscode, spec);
    if (r.filled) return;
    await vscode.env.clipboard.writeText(fill);
    if (!tab.closed) this._post(tab, { type: 'notice', id: m.id, text: [r.note, 'The line about this email is on the clipboard.'].filter(Boolean).join(' ') });
  }

  /** Opens `url` in the browser just as the email has it, as a string: VS Code takes one, though its type says Uri.
   *  Handed a Uri, it decodes the query and encodes it again, which breaks an address inside an address (each link of
   *  an email, once Outlook's Safe Links has wrapped it) and turns a %2B into a +. */
  _open(url) { Promise.resolve(vscode.env.openExternal(url)).catch((e) => this.log(e)); }

  /** A message to a tab's page. One that can't be sent (VS Code throws for a post it can't make into JSON) is logged,
   *  unless the tab has closed, and then `onFailed` is called. */
  _post(tab, message, onFailed) {
    const failed = (e) => {
      if (!tab.closed) this.log(`Sending a thread's tab a message failed (${message && message.type}): ${(e && e.name) || 'Error'}: ${(e && e.message) || e}`);
      if (onFailed) onFailed();
    };
    try { Promise.resolve(tab.panel.webview.postMessage(message)).catch(failed); } catch (e) { failed(e); }
  }

  /** The tab's view, to its page: each email's tree once (tab.sent), since the page was loaded, which keeps it till it's
   *  built (media/thread.js). A later post names it by its key alone, while each post names it: one that doesn't (the
   *  email shows as text) lets it go, and its tree is sent again. A post that couldn't be sent leaves them all to be. */
  _postView(tab) {
    const sent = new Map();
    const messages = tab.view.messages.map((v) => {
      if (typeof v.key !== 'string') return v;
      const had = tab.sent.get(v.id) === v.key;
      sent.set(v.id, v.key);
      if (!had) return v;
      const { tree, ...named } = v;
      return named;
    });
    tab.sent = sent;
    this._post(tab, { ...tab.view, messages }, () => { tab.sent = new Map(); });
  }

  _counting(id) {
    const store = this.store();
    return !!store && store.emails().some((r) => r.conversationId === id && r.state === 'counting');
  }

  /** Each tab shows whether its thread still counts. */
  _showCounting() {
    for (const tab of this.tabs.values()) {
      if (!tab.view) continue;
      const counting = this._counting(tab.id);
      if (counting !== tab.view.counting) { tab.view.counting = counting; this._postView(tab); }
    }
  }

  /** What the box shows: the email it answers, the line for Reply all and for Reply, and whether that email is a newer one
   *  than the page showed before. null when no email from a person is left (the page offers Open in Outlook). Its calls
   *  to the mailbox go through graph (_read). */
  async _replyOf(tab, sign, messages, mine, now, graph = (fn) => fn()) {
    const shown = tab.view && tab.view.reply;
    const before = tab.noBaseline ? null : shown;
    let target;
    try {
      target = await replyTarget(messages, async (id) => {
        if (!tab.headers.has(id)) tab.headers.set(id, await graph(() => sign.mail.headers(id)));
        return tab.headers.get(id);
      }, mine);
    } catch (e) {
      this.log(`Reading headers failed: ${(e && e.name) || 'Error'}${e && e.status ? ' ' + e.status : ''}: ${(e && e.message) || e}`);
      return shown || null;   // a read that failed keeps what the page shows
    }
    tab.noBaseline = false;   // only a read that worked out the target starts the baseline again
    if (!target) return null;
    const index = (id) => messages.findIndex((x) => x.id === id);
    const own = fromHim(target, mine);
    const newer = !own && !!before && (before.answering !== target.id ? index(before.answering) >= 0 && index(target.id) > index(before.answering) : before.newer);
    const line = (all) => replyLine(target, recipients(target, { all, addresses: mine }), { mine: own, newer, now });
    return { answering: target.id, all: line(true), one: own ? null : line(false), newer };
  }

  /**
   * The trees of the thread's emails, the page's to build them from: { byId, keep }, byId each one's { tree, key }.
   * Only the newest 100 emails' HTML is read: read again only when one of them is an email the last read didn't go
   * through, and then only for those, or for all when the sign-in changed. What has left them (gone from the thread, or
   * pushed out by newer ones) is let go at each read, whether it reads or not, and read again if it comes back.
   *
   * Each email's tree is made in a worker (htmlTreeWorker; this.htmlTree stands in for it in tests), off the host's
   * thread and outside the mailbox's queue, one after another, newest first, until the read has spent READ_MS on them:
   * those it hasn't reached by then show as text, and the next read goes through them. A read that overtook one still
   * going through the tab's HTML has only what was left of that one's time (tab.due): the tab shows by when it would
   * have. One with no tree shows as text: its HTML over a megabyte, or, as the log says, too big to show as written, too
   * long to go through, or failed. A read that is stale (overtaken, its tab closed, another sign-in) makes no more
   * trees, and the one it's making is stopped once it's overtaken or its tab closes (signal, _read).
   *
   * keep is what the tab keeps once the read is its newest (_read), or null when the read failed: that is logged, and
   * leaves what was read before, the rest of the emails as text. Its calls to the mailbox go through graph (_read).
   */
  async _htmlOf(tab, sign, messages, { graph, stale, signal }) {
    const had = tab.html && tab.html.sign === sign ? tab.html : null;
    const ids = new Set(messages.slice(-HTML_MOST).map((m) => m.id));
    const kept = () => new Map(had ? [...had.byId].filter(([id]) => ids.has(id)) : []);
    const fresh = had ? [...ids].filter((id) => !had.ids.has(id)) : null;
    if (had && !fresh.length) { const byId = kept(); return { byId, keep: { sign, ids, byId } }; }
    let read;
    try {
      read = await graph(() => sign.mail.htmlOf(tab.id, fresh ? { want: new Set(fresh) } : {}));
    } catch (e) {
      this.log(`Reading a thread's HTML failed: ${(e && e.name) || 'Error'}${e && e.status ? ' ' + e.status : ''}: ${(e && e.message) || e}`);
      return { byId: kept(), keep: null };
    }
    const byId = kept();
    const gone = new Set(ids);   // the emails this read has gone through: the next reads those not among them
    const todo = fresh ? new Set(fresh) : ids;   // a draft, or one past the newest 100, isn't gone through
    const clock = this.readClock || (() => performance.now());
    const begun = clock();
    const owed = tab.due > begun;   // a read it overtook was going through the tab's HTML, and had time left
    const until = owed ? tab.due : begun + READ_MS;
    tab.due = until;
    let late = 0, first = !owed;
    for (const id of [...ids].reverse()) {   // newest first
      const h = todo.has(id) ? read.get(id) : undefined;
      if (!showsAsHtml(h)) continue;   // none (it is text), or over a megabyte: it shows as text
      if (stale()) return { byId, keep: null };
      const left = until - clock();
      if (!first && left <= 0) { gone.delete(id); late++; continue; }
      // the first tree has the worker's whole deadline, though the read's clock has moved since it began; one after it,
      // what's left of the read's time: one stopped then is cut short, not too long, and the next read goes through it,
      // as it does one the worker says is late (its wait for others' trees took some of its time)
      const deadline = first ? DEADLINE_MS : Math.min(DEADLINE_MS, left);
      first = false;
      const made = await (this.htmlTree || this.treeWorker.htmlTreeOf)(h, { deadline, signal });
      if (stale()) return { byId, keep: null };
      if (made && made.tree) byId.set(id, { tree: made.tree, key: made.key, size: made.size, arrays: made.arrays, strings: made.strings });
      else if (made && (made.over === 'late' || (made.over === 'time' && deadline < DEADLINE_MS))) { gone.delete(id); late++; }
      else this.log(noTree(made && made.over));
    }
    if (late) this.log(`Going through a thread's HTML took over ${READ_MS / 1000} s: ${late} ${late === 1 ? 'email shows' : 'emails show'} as text till the next read`);
    return { byId, keep: { sign, ids: gone, byId } };
  }

  /** The tab keeps the trees of its newest read, and lets go of the pictures of the emails whose tree it no longer has. */
  _keepHtml(tab, keep) {
    tab.html = keep;
    for (const kept of [tab.pictures, tab.webOf]) if (kept) for (const id of kept.keys()) if (!keep.byId.has(id)) kept.delete(id);
  }

  /** What the page is given of an email's HTML: the tree it builds the email from, and the tree's key, which names its
   *  HTML; none of a junk email's, nor of one with no tree (_htmlOf), or past what a post may carry (_postable): it shows
   *  as text. */
  _htmlFor(m, byId) {
    const t = m.folder === 'junk' ? null : byId.get(m.id);
    return t ? { tree: t.tree, key: t.key } : {};
  }

  /** The trees the thread's page may have, newest first, while what they come to as JSON is POST_MOST at most, and what
   *  they cost the tab to copy COPY_MOST: the emails before the one that would pass either show as text, and the log
   *  says so, once for the tab while as many are (tab.leftOut: a check reads each open tab every two minutes). */
  _postable(tab, messages, byId) {
    const out = new Map();
    let size = 0, copy = 0, left = 0;
    for (let i = messages.length - 1; i >= 0; i--) {
      const m = messages[i];
      const t = m.folder === 'junk' ? null : byId.get(m.id);
      if (!t) continue;
      size += t.size || 0;
      copy += (t.size || 0) + ARRAY_COPY * (t.arrays || 0) + STRING_COPY * (t.strings || 0);
      if (size > POST_MOST || copy > COPY_MOST) left++; else out.set(m.id, t);
    }
    if (left && left !== tab.leftOut) this.log(`A thread's HTML is too much to send its tab at once: ${left} ${left === 1 ? 'email shows' : 'emails show'} as text`);
    tab.leftOut = left;
    return out;
  }

  /** One of the thread's emails the page names, unless it is junk: its pictures are never fetched. */
  _shown(tab, id) {
    const m = typeof id === 'string' && tab.thread ? tab.thread.messages.find((x) => x.id === id) : null;
    return m && m.folder !== 'junk' ? m : null;
  }

  /** The tree of one of the thread's emails the page names, if the page is given one: none of a junk email's, nor of
   *  one that shows as text, which has no pictures to read and isn't gone through for them. */
  _ownTree(tab, id) {
    const own = this._shown(tab, id) && tab.html && tab.html.byId.get(id);
    return own ? own.tree : null;
  }

  /** The pictures sent with an email, for its box: those its tree shows, read once for the tab, through the mailbox's
   *  queue, and answered as data URIs by Content-ID, those that are pictures. An email whose tree shows none, or that
   *  shows as text, is answered with none, unread. A read that fails, or can't be made for want of a sign-in, is
   *  answered as failed, so the page asks again at its next read; a failure is logged, and the next ask reads again. */
  async _pictures(tab, m) {
    if (!this._shown(tab, m.id)) return;
    const own = this._ownTree(tab, m.id);
    const want = own ? cidsOf(own) : new Set();
    if (!want.size) { this._post(tab, { type: 'pictures', id: m.id, pictures: {} }); return; }
    const failed = { type: 'pictures', id: m.id, failed: true };
    const sign = this.signIn();
    if (!sign) { this._post(tab, failed); return; }
    if (!tab.pictures) tab.pictures = new Map();
    let got = tab.pictures.get(m.id);
    if (!got) {
      // its turn in the queue may come after the tab has closed: then nothing is read
      const read = () => (tab.closed ? [] : sign.mail.inlinePictures(m.id, { want }));
      got = (this.serial ? this.serial.run(read) : read()).then((list) => Object.fromEntries(list.map((p) => [p.contentId, dataUri(p.bytes)]).filter((p) => p[1])));
      tab.pictures.set(m.id, got);
    }
    try {
      const pictures = await got;
      if (!tab.closed) this._post(tab, { type: 'pictures', id: m.id, pictures });
    } catch (e) {
      if (tab.pictures.get(m.id) === got) tab.pictures.delete(m.id);
      this.log(`Reading an email's pictures failed: ${(e && e.name) || 'Error'}${e && e.status ? ' ' + e.status : ''}: ${(e && e.message) || e}`);
      if (!tab.closed) this._post(tab, failed);
    }
  }

  /** The web pictures of one of the thread's emails the page names, none of a junk email's: the https addresses its tree
   *  gives its pictures, worked out once for that tree. */
  _webOf(tab, id) {
    const own = this._ownTree(tab, id);
    if (own === null) return null;
    if (!tab.webOf) tab.webOf = new Map();
    const had = tab.webOf.get(id);
    if (had && had.tree === own) return had.urls;
    const urls = webPicturesOf(own);
    tab.webOf.set(id, { tree: own, urls });
    return urls;
  }

  /** A picture on the web, after his Show pictures: only one the email's tree shows, fetched once for the tab
   *  (pictures.js), four at a time for all the tabs, the tabs taking turns, none whose tab has closed by its turn, and
   *  answered as a data URI, or as failed. A tab takes 300 addresses: one past them is answered as failed, unfetched,
   *  and those taken are still fetched. Once its pictures come to 50 MB, the one that passed it is answered as failed,
   *  and so is every one still on its way: one already being fetched when it comes, one waiting its turn unfetched.
   *  What it fetched is kept for the tab, until it closes, so no address is fetched twice. */
  async _webPicture(tab, m) {
    const own = typeof m.url === 'string' ? this._webOf(tab, m.id) : null;
    if (!own || !own.has(m.url)) return;
    if (!tab.web) { tab.web = new Map(); tab.webBytes = 0; }
    const answer = (src) => {
      if (!tab.closed) this._post(tab, src ? { type: 'webPicture', id: m.id, url: m.url, src } : { type: 'webPicture', id: m.id, url: m.url, failed: true });
    };
    let got = tab.web.get(m.url);
    if (!got) {
      if (tab.webFull || tab.web.size >= WEB_TAB_MOST) { this._webLimitReached(tab); answer(null); return; }
      got = this._webLimit.run(() => (tab.closed || tab.webFull ? null : fetchWebPicture(m.url, { fetch: this.fetchWeb || globalThis.fetch })), tab).then((src) => {
        if (!src || tab.webFull) return null;
        if (tab.webBytes + src.length > WEB_TAB_BYTES) { tab.webFull = true; this._webLimitReached(tab); return null; }
        tab.webBytes += src.length;
        return src;
      }, (e) => {
        this.log(`Fetching a web picture failed: ${(e && e.message) || e}`);
        return null;
      });
      tab.web.set(m.url, got);
    }
    answer(await got);
  }

  /** A tab's web pictures reached a limit, its 300 addresses or its 50 MB: logged once for the tab. */
  _webLimitReached(tab) {
    if (tab.webLimitSaid) return;
    tab.webLimitSaid = true;
    this.log(`A thread's web pictures reached their limit (${WEB_TAB_MOST} pictures, ${WEB_TAB_BYTES / 1024 / 1024} MB): no more are fetched in its tab`);
  }

  /** Reads the thread and shows it. A failed first read says so in the tab; a failed later one keeps what is shown.
   *  With no sign-in yet (a tab brought back after a reload, before it is back) there is nothing to read with: the tab
   *  waits, saying nothing, and reads with the next refresh, which a sign-in brings. With `serial` (the mailbox's
   *  queue), each of its calls to the mailbox takes its turn in it. */
  async _read(tab, serial) {
    const read = ++tab.reads;   // a read that another has overtaken changes nothing
    if (tab.trees) tab.trees.abort();   // and the tree it's making is stopped (htmlTreeWorker)
    const trees = tab.trees = new AbortController();
    const sign = this.signIn();
    if (!sign) return;
    // nor does one begun under an earlier sign-in: its messages are of that account's mailbox
    const stale = () => read !== tab.reads || this.tabs.get(tab.id) !== tab || this.signIn() !== sign;
    const graph = serial ? (fn) => serial.run(fn) : (fn) => fn();
    try {
      const [{ messages, older }, addresses] = await Promise.all([graph(() => sign.mail.threadOf(tab.id)), graph(() => sign.addresses())]);
      if (stale()) return;
      const mine = new Set(addresses.map((a) => String(a).toLowerCase()));
      const now = this.now();
      const reply = await this._replyOf(tab, sign, messages.filter((m) => m.folder !== 'deleted'), mine, now, graph);
      if (stale()) return;
      tab.mine = mine;
      if (tab.owed && this.store()) {
        // signed in again: what it couldn't do without a sign-in, before the page can offer Send; a kept Send while the
        // tab is busy with another reply is looked for aside
        const { out } = tab.owed;
        tab.owed = null;
        const aside = out && tab.reply && tab.reply.pendingId !== out.pendingId && this._busyWith(tab, tab.reply.pendingId);
        this._bg(aside ? this._lookOut(tab, out) : out ? this._answerOut(tab, out) : this._fromRecord(tab, { look: true }));
      }
      const { byId: html, keep } = await this._htmlOf(tab, sign, messages, { graph, stale, signal: trees.signal });
      if (stale()) return;   // an overtaken read keeps none of its trees: the newer one's stay
      tab.due = null;   // the tab shows: the next read has its own time
      if (keep) this._keepHtml(tab, keep);
      const subject = cleanSubject(messages.length ? messages[messages.length - 1].subject : '');
      tab.thread = { conversationId: tab.id, subject, messages };
      this._copy(tab);
      const sent = this._postable(tab, messages, html);
      tab.view = {
        type: 'thread', conversationId: tab.id, account: this._account(), subject, counting: this._counting(tab.id), reply,
        ...(older ? { older: true } : {}),
        messages: messages.map((m) => ({
          id: m.id, from: nameOf(m.from), to: namesOf(m.toRecipients), cc: namesOf(m.ccRecipients), ...this._facesOf(tab, m),
          when: dayClock(m.receivedDateTime || m.sentDateTime, now), segments: pageSegments(m),
          ...this._htmlFor(m, sent),
          attachments: (m.attachments || []).map((a) => ({ name: a.name, size: a.size })), mine: fromHim(m, mine),
          ...(MARKS[m.folder] ? { mark: MARKS[m.folder] } : {}),
          ...(m.folder === 'junk' ? { junk: true } : {}),   // its words show as words: no key in them is a link
        })),
      };
      // the tab's label stays the kind (TAB_TITLE, set at attach); the subject rides tab.view to the page's header
      this._postView(tab);
    } catch (e) {
      if (stale()) return;
      this.log(`Reading a thread failed: ${(e && e.name) || 'Error'}${e && e.status ? ' ' + e.status : ''}: ${(e && e.message) || e}`);
      if (!tab.view) this._post(tab, { type: 'failed', conversationId: tab.id, account: this._account() });
    }
  }
}

module.exports = { Threads, VIEW_TYPE, isHttps };
