'use strict';
// Email (pigeon), the part's frame: the view's state, the commands its welcome lines run, the one hold on mail
// Teams' sign-in keeps while Email is on, and, while the view is ready, a check every two minutes whose result the
// sidebar shows, his folders and a search, read while the view is on screen, and a tab for each thread he opens, a reply
// box under it, and the plain-text copies of the open threads that agents read.
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const vscode = require('vscode');
const { viewState } = require('./viewState');
const { createGraph } = require('./graph');
const { createServerClock } = require('./serverClock');
const { createFaces } = require('./faces');
const { createMail } = require('./mail');
const { createStore, accountIn } = require('./store');
const { createChecker } = require('./checker');
const { createPoller } = require('./poller');
const { createSerial } = require('./serial');
const { createFolders, endsRound } = require('./folders');
const { rowsOf, badgeOf, needsYouLine, recordRow, messageRow, foldOf, countsOf } = require('./list');
const { tldrMessages } = require('./ask');
const { createClaims, createAheadPass, listText, stampOf, tldrShape, verdictShape, VERDICT_KINDS } = require('./ahead');
const { createCounts, dayOf } = require('./counts');
const { ccOnly } = require('./rules');
const { offRules, offNames, offSaid } = require('./switches');
const { addRule } = require('./addRule');
const { EmailSidebar } = require('./sidebar');
const { Threads, VIEW_TYPE, isHttps } = require('./thread');
const { ASK_EVERY_MS, ASK_SOON_MS } = require('./jiraLinks');
const { createSavedTabs } = require('./savedTabs');
const { createCopies, oneLine } = require('./copies');
const { hideText, holderFor } = require('./secretHide');
const { createCopiesOpen, clearOnce } = require('./copiesOpen');
const { createFrontSignal } = require('./front');

const CHECK_EVERY_MS = 120000;
const DAY_MS = 86400000;

const OPEN_TABS_KEY = 'pigeon.openTabs.v1';   // workspaceState: the thread tabs open in this workspace (savedTabs.js)
const AGENT_FILES = 'agentFiles';   // email.agentFiles: whether the copies are written
const TEAMS_SWITCH = 'teams.enabled';   // agenticWorks.teams.enabled, the setting that switches the Teams part
// the first line of needs-you.email, the list of what needs him, at the top of ~/.cache/agentic-works (note 630)
const LIST_TITLE = "Needs you in Email: the email threads waiting on you now, newest first. Written by Agentic Works' Email part.";
// Add rule's line in the sidebar (note 611): why an email stays out of Needs you, and why no rule was made
const RULE_STAYS_OUT = { left: 'it has left the Inbox', before: 'it came before Needs you started', answered: 'you answered it', cleared: 'you cleared it' };
const RULE_FAILED = {
  gone: { text: 'This email is gone: no rule was added.', retry: false },
  cannot: { text: "This email can't have a rule: no rule was added.", retry: false },
  unreachable: { text: "Couldn't reach Microsoft: no rule was added.", retry: true },
  // the sign-in over meanwhile (a lost one, say): Add rule stops before it writes anything
  stale: { text: "Couldn't reach Microsoft: no rule was added.", retry: true },
};
// Email: Needs You Rules (note 611), with no rule to list: how to add one, or how many rules' files can't be read
const NO_RULES = 'No Needs you rules yet. Add one with Needs me on an email in the Inbox.';
const SIGN_IN_FIRST = 'Sign in to Email first: the rules you made with Needs me are kept for each account.';
const NO_RULES_READ = (n) => `No Needs you rules can be shown: ${n === 1 ? 'a rule' : `${n} rules`} can't be read.`;

let current = null;

// `deps` is for tests only: fetch, configDir, cacheDir, now, timers, sleep, watch.
function activate(context, deps = {}) {
  const subs = [];
  const now = deps.now || Date.now;
  // what time it is at Microsoft, as the date of each of its answers says (note 320, "Whose time it is"): what is set
  // against an email's time goes by it, and what he reads, by this computer's
  const clock = createServerClock({ now }), siteNow = clock.now;
  const configDir = deps.configDir || path.join(os.homedir(), '.config', 'agentic-works');
  const output = vscode.window.createOutputChannel('Email');
  subs.push(output);
  const log = (line) => output.appendLine(line);
  const cacheDir = deps.cacheDir || path.join(os.homedir(), '.cache', 'agentic-works');
  const agentFiles = () => vscode.workspace.getConfiguration('email').get(AGENT_FILES, true) !== false;
  const teamsOn = () => vscode.workspace.getConfiguration('agenticWorks').get(TEAMS_SWITCH, true) !== false;
  // Needs you's TL;DRs (note 630) are made and shown only while the Agents part is on, and its switch is too
  const tldrOn = () => vscode.workspace.getConfiguration('agenticWorks').get('agents.enabled', true) !== false
    && vscode.workspace.getConfiguration('agents').get('needsYouTldr.enabled', true) !== false;
  // the rules of Needs you that he switched off (note 613), and whether "email to you from a person" is on
  const rulesOff = () => offRules((k) => vscode.workspace.getConfiguration('email').get(k));
  const toYouOn = () => !rulesOff().has('toYou');
  // Not for you (note 610): a thread the TL;DR's run is sure asks nothing of him is in the fold only while the TL;DR is
  // on and the filter's own switch is too. Off, no verdict is asked, and every thread is in Needs you, as before
  const foldOn = () => tldrOn()
    && vscode.workspace.getConfiguration('agents').get('needsYouFilter.enabled', true) !== false;
  // Needs you's counts (note 610), by day, keyed by the email's id: the threads its rule let in, what the model moved,
  // and what it left unjudged. Beside the records, not among them: a Sign Out empties those and leaves these, which
  // hold no text. A count with no id would count again each time: none is made
  const counts = createCounts({ dir: path.join(configDir, 'email', 'counts'), now });
  const addCount = (name, id) => { if (typeof id === 'string' && id) counts.add(name, id); };
  let lastDrawn = null;   // the records the last refresh drew, each with its `fold` (null: none drawn), for the counts

  let service;            // Teams' sign-in while it is offered
  let serviceListener = null;
  let wanting = null;     // the one hold on mail, while the service is there
  // Email's own flags; the service's signedIn and mail changes clear them. Only `refused` is set in this file for now.
  const flags = { lost: false, refused: false, cantRead: false };
  let shown;

  // Checks: the folder every window shares (made at the first sign-in), a checker for each sign-in, and what the view
  // says about the last check.
  let store = null;
  let storeListener = null;
  let checker = null;
  let retrying = false;
  let forceNext = false;   // the next run is Check Now's: the 60-second skip doesn't apply

  // Thread tabs: the sign-in's mail, whose `me` answers from one ask of Graph for each sign-in.
  let signIn = null;      // { mail, addresses(), name() } of the current sign-in
  let switchingOff = false;
  let disposed = false;   // Email stopped: an answer that comes later starts nothing again
  const saved = createSavedTabs({ state: context.workspaceState, key: OPEN_TABS_KEY, viewType: VIEW_TYPE, tabGroups: vscode.window.tabGroups, graceMs: deps.restoreGraceMs, handOverMs: deps.handOverMs });
  // What the secret rules find is hidden in the copies agents read and in what the list keeps (note 721). The service is
  // the Agents part's; a context without services (a test of its own) hides with the short placeholder.
  const secretUse = context.services ? context.services.use('secretValues') : undefined;
  if (secretUse) subs.push(secretUse);
  const holder = holderFor(secretUse);
  const hideShort = (t) => hideText(t, { exceptions: holder.hiding().exceptions });
  const copiesOpen = createCopiesOpen({ part: 'email', dir: deps.copiesOpenDir || (deps.cacheDir ? path.join(deps.cacheDir, 'copies-open') : undefined) });
  const copiesDir = path.join(cacheDir, 'copies', 'email');   // the copies, .hidden-1, threads/ and photos/; current.email and needs-you.email are at the top of cacheDir
  const copies = createCopies({ dir: copiesDir, currentFile: path.join(cacheDir, 'current.email'), listFile: path.join(cacheDir, 'needs-you.email'), enabled: agentFiles, now, holder, open: copiesOpen, log, tldrOf });
  // the thread tabs' reads and the folders' go one at a time, in the order asked; the checks never wait on them
  const serial = createSerial();
  const photosDir = path.join(copiesDir, 'photos');   // also a resource root of the thread tabs
  // People's photos, shared: the list and the reading view show them, from this one `faces`. Its
  // Graph is the current sign-in's, so a photo is asked only while signed in (a failure is transient: asked again).
  let photoGraph = null;
  const faces = createFaces({
    dir: photosDir, now,
    bytes: (p, o) => (photoGraph ? photoGraph.bytes(p, o) : Promise.reject(Object.assign(new Error('Not signed in'), { name: 'SignInNeeded' }))),
  });
  const threads = new Threads({
    services: context.services, faces, photosDir, copies, frontChanged: createFrontSignal(vscode), serial,
    extensionUri: context.extensionUri, now, siteNow, saved, log, hide: hideShort, signIn: () => signIn, store: () => store, chatEveryMs: deps.chatEveryMs, onCleared: () => refresh(),
    account: () => accountIn(path.join(configDir, 'email')),   // read from the folder: no sign-in is needed to know it
    tldrOf, toYouOn,
  });
  // which links are the Jira part's (note 411): asked now; again 2, 5, 15 and 45 s on, as the Jira part, starting with this
  // window, signs in and checks Confluence; then every few minutes (a tab asks too, as it comes to the front)
  const askLinkRules = () => threads.refreshLinkRules().catch((e) => log(e));
  askLinkRules();
  const linkSoon = ASK_SOON_MS.map((ms) => { const t = setTimeout(askLinkRules, ms); if (t.unref) t.unref(); return t; });
  const linkTimer = setInterval(askLinkRules, ASK_EVERY_MS);
  if (linkTimer.unref) linkTimer.unref();
  subs.push({ dispose: () => { clearInterval(linkTimer); for (const t of linkSoon) clearTimeout(t); } });
  // Copies written before they were hidden go, once, and the open tabs write theirs again; then the copies no window
  // shows any more (a window that died with tabs open), before any tab loads
  if (clearOnce(copiesDir, () => { try { copies.clearAll(); } catch (e) { log(e); throw e; } })) threads.recopy();
  try {
    let names = []; try { names = fs.readdirSync(path.join(copiesDir, 'threads')); } catch (_) { /* none */ }
    copiesOpen.sweep(names.filter((n) => n.endsWith('.email')).map((n) => path.join(copiesDir, 'threads', n)));
  } catch (e) { log(e); }
  // the list of what needs him (note 630) is kept only while the copies and the TL;DR switch are on: one left from
  // before either went off while no window ran (another machine's settings, say) goes now
  if (!agentFiles() || !tldrOn()) copies.dropList();

  // His folders, and the search: read again in rounds (after each check that works while the view is on screen, and as
  // it comes on screen) and when he picks one. A read of an earlier sign-in shows nothing: the model compares `sign()`
  // by identity.
  const folders = createFolders({ sign: () => signIn, serial, now, onChange: () => refresh() });
  // Needs you is a section above the quick links, its emails always under its line, and not a pick (Sean, 2026-12-15:
  // "we show the needs you chats right under the Needs you line. can we do the same with email?")
  const QUICK_LINKS = [{ key: 'inbox', name: 'Inbox' }, { key: 'sent', name: 'Sent Items' }];
  const INBOX = { key: 'inbox', tab: 'focused', name: '' };
  const NOTE_READ = "Couldn't read this folder.";
  const NOTE_LIST = "Couldn't read your folders.";
  let sel = INBOX;            // what the list under the quick links shows: the Inbox (Focused or Other), a folder, the search
  let beforeSearch = sel;     // what it showed before the search, which Close Search returns to
  // the page's search box (Sean, 2026-12-15): 🔍 opens it, and adds one to `focus`, which puts the cursor in it; it
  // stays open while a search shows, and closes with the search, at his next pick, and at Sign Out
  const box = { open: false, focus: 0 };
  let ruleLine = null;        // Add rule's line (note 611): { emailId, kind: 'adding' | 'out' | 'failed', text, retry }
  let ruleLineBy = null;      // the sign-in whose Add rule set the line; not in the state posted, as it holds functions
  let sentId = null;          // the id of Sent Items, once asked: the quick link names it by its Outlook name

  const isNode = (e) => !!e && (e.kind === 'folder' || e.kind === 'other' || e.kind === 'search');
  const inOrder = (nodes, depth = 0) => nodes.flatMap((n) => [{ node: n, depth }, ...inOrder(n.children || [], depth + 1)]);
  const placed = () => inOrder(folders.list.top).map((x) => x.node);

  /** The model's node for `s`: null for what is not (yet) there. */
  function nodeFor(s) {
    if (s.key === 'search') return folders.search;
    const here = placed();
    const node = s.key === 'inbox' ? here.find((n) => n.other) : here.find((n) => n.id === (s.key === 'sent' ? sentId : s.key));
    return node && node.other && s.tab === 'other' ? node.other : node;
  }

  /** The nodes that show `s` open: Other shows only while its Inbox is open, as the rounds read it. */
  function openFor(s) {
    const node = nodeFor(s);
    if (!node) return [];
    return node.kind === 'other' ? [placed().find((n) => n.other === node), node].filter(Boolean) : [node];
  }

  const handlers = {
    pick: (key) => { if (box.open) { box.open = false; refresh(); } pick(key).catch(log); },
    tab: (t) => { if (t === 'focused' || t === 'other') select({ ...sel, tab: t }); },
    open: (id) => openRow(id),
    clear: (id, emailId) => clear(id, emailId),
    more: () => { const node = nodeFor(sel); if (node) Promise.resolve(inProgress(() => folders.more(node))).catch(log); },
    // Enter in the box: his whole mailbox, as a new search that replaces the last
    search: (words) => {
      if (shown !== 'ready' || typeof words !== 'string' || !words.trim()) return;
      box.open = true;
      select({ key: 'search', tab: 'focused', name: '' });
      Promise.resolve(inProgress(() => folders.find(words.trim()))).catch(log);
    },
    // its ✕, Escape, or Close Search: the box goes, and a search with it, back to where he was
    closeSearch: () => { box.open = false; if (sel.key === 'search') select(beforeSearch); else refresh(); },
    cmd: (id) => runCommand(id),
    shown: () => { if (shown === 'ready') folders.round().catch(log); },
    // Not for you (note 610): Needs me brings a thread of the fold back up, and Clear all clears the fold's threads,
    // each only while its row is still the email the page showed it for
    needsMe: ({ id, emailId }) => needsMe(id, emailId),
    clearAll: (rows) => clearAll(rows),
    // Add rule on an Inbox row, and OK on its line (note 611)
    addRule: (emailId) => { addRuleFor(emailId).catch(log); },
    closeRuleLine: () => { ruleLine = null; refresh(); },
    // Remove rule on a row's your rule, and from Email: Needs You Rules
    removeRule: (key) => removeRule(key),
  };
  // hidden and always empty: its badge is the activity-bar badge, set on each check so it shows before the webview is ever opened
  const badgeView = vscode.window.createTreeView('pigeon.badge', { treeDataProvider: { getChildren: () => [], getTreeItem: (e) => e } });
  const sidebar = new EmailSidebar(context.extensionUri, { faces, photosDir, handlers });
  subs.push(
    vscode.window.registerWebviewViewProvider('pigeon.list', toldSideBar(context, 'pigeon.list', sidebar), { webviewOptions: { retainContextWhenHidden: true } }),
    sidebar,
    badgeView,
  );
  const offFaces = faces.onChanged(() => sidebar.facesChanged());
  subs.push({ dispose: () => { (offFaces.dispose || offFaces)(); } });

  /** Shows `next`: what the old place had open closes (the search goes), and the new place opens, read at once. */
  function select(next) {
    const had = openFor(sel);
    const wasSearch = sel.key === 'search';
    if (next.key === 'search' && !wasSearch) beforeSearch = sel;
    sel = next;
    ruleLine = null;
    const keep = openFor(sel);
    if (wasSearch && next.key !== 'search') folders.closeSearch();
    for (const node of had) if (!keep.includes(node) && node.kind !== 'search') folders.closed(node);
    refresh();
  }

  /** The page's pick: a quick link, or a folder of the dropdown. */
  async function pick(key) {
    if (typeof key !== 'string' || !key || key === 'needs' || key === 'search' || shown !== 'ready') return;   // Needs you is no pick
    if (key === 'sent') await ensureSent(true);
    const next = { key, tab: 'focused', name: '' };
    const node = nodeFor(next);
    // not found: the list is not read yet, or couldn't be (the page says so), and the pick waits for it; one that
    // can't be in a list that is read is not a pick
    if (!node && folders.list.state === 'ready' && (key !== 'sent' || sentId)) return;
    if (node && key !== 'inbox' && key !== 'sent' && node.other) next.key = 'inbox';   // the Inbox from the dropdown is the quick link's
    else if (node && key !== 'sent' && sentId && node.id === sentId) next.key = 'sent';
    select(next);
  }

  /** Sent Items' id, asked of Outlook by its name. Asked once for each sign-in unless `again` (a new pick of it, or
   *  Retry): a refresh never asks again, so a failure cannot make a loop of asks. */
  let askingSent = null;
  let askedSentFor = null;
  function ensureSent(again = false) {
    const s = signIn;
    if (sentId || !s) return Promise.resolve();
    if (askingSent) return askingSent;
    if (askedSentFor === s && !again) return Promise.resolve();
    askedSentFor = s;
    askingSent = serial.run(() => s.mail.wellKnown()).then((known) => { if (s === signIn) sentId = known.sentitems || null; },
      (e) => { log(String(e)); }).finally(() => { askingSent = null; refresh(); });   // refresh asks no more: it shows the note
    return askingSent;
  }

  /** A row of Needs you, a folder or the search, by the id the page has: its thread's tab; a draft's, the draft in
   *  Outlook on the web, where it is finished, since a tab can't edit one. */
  function openRow(id) {
    const node = nodeFor(sel);
    const message = node && (node.rows || []).find((m) => (m.conversationId || m.id) === id);
    if (message) { openMessage(message); return; }
    if (store && rowsOf(store.emails()).some((r) => r.conversationId === id)) threads.open(id);   // a row of Needs you
  }

  function openMessage(message) {
    const { isDraft, webLink, conversationId } = message || {};
    if (isDraft) return isHttps(webLink) ? vscode.env.openExternal(webLink) : undefined;
    if (typeof conversationId === 'string' && conversationId) threads.open(conversationId);
    return undefined;
  }

  /** Clear goes as far as its row (note 613): through the email `emailId` the page showed the row for, when it is of
   *  that thread, so one that came since stays; else through the row's email as it is now; with neither, nothing. */
  function clear(conversationId, emailId) {
    if (!store || !conversationId) return;
    const emails = store.emails();
    const to = emails.find((r) => r.id === emailId && r.conversationId === conversationId)
      || rowsOf(emails, { toYou: toYouOn() }).find((r) => r.conversationId === conversationId);
    if (to) store.clear(conversationId, { through: to.receivedDateTime });
    refresh();
    threads.recount();   // its tab, if open, at once: the folder's watch may come later, or not at all
  }

  /**
   * Needs me (note 610): a thread of the fold, while its row is still the email `emailId` the page showed it for, is
   * held for that email, so the fold gives it back up in every window, until a newer email of it counts; `back` is
   * counted. Only while the folder is this window's account's.
   */
  function needsMe(conversationId, emailId) {
    if (!store || !ownFolder()) return;
    const r = rowsOf(store.emails()).find((x) => x.conversationId === conversationId);
    if (r && r.id === emailId && store.hold(emailId)) addCount(`email.toYou${r.verdict && r.verdict.by === 'codex' ? '.codex' : ''}.back`, emailId);
    refresh();
  }

  /**
   * Clear all (note 610): each of `rows` ({ id, emailId }, as the page showed the fold) whose row is still that email,
   * and in the fold now, is cleared through that email's time, so an email that came since stays; then one refresh.
   */
  function clearAll(rows) {
    if (!store || !ownFolder()) return;
    const on = foldOn(), emails = store.emails();
    const byId = new Map(rowsOf(emails).map((r) => [r.conversationId, r]));
    for (const { id, emailId } of rows) {
      const r = byId.get(id);
      if (r && r.id === emailId && foldOf(r, on, emails)) store.clear(id, { through: r.receivedDateTime });
    }
    refresh();
    threads.recount();   // their tabs, if open, at once, as Clear's
  }

  const adding = new Map();   // email id → the sign-in whose Add rule of it is out: a second click reads nothing more

  /**
   * Add rule (note 611) from a row's email, the Inbox's or a search's, only while signed in with the folder this
   * window's account's. The line says it is being added, then how it went: none when the email is in Needs you, and
   * Microsoft out of reach when the sign-in of the click is over, as nothing was written. Only the result of the email
   * and the sign-in that set the line changes it: one of another email, or of an earlier sign-in, leaves it alone.
   */
  async function addRuleFor(emailId) {
    const s = signIn;
    if (shown !== 'ready' || !s || !ownFolder()) return;
    // no check of knownAccount: each change of it also drops or replaces signIn, so s === signIn covers it
    const alive = () => s === signIn && ownFolder();
    ruleLine = { emailId, kind: 'adding', text: 'Adding the rule…', retry: false };
    ruleLineBy = s;
    refresh();
    if (adding.get(emailId) === s) return;
    adding.set(emailId, s);
    let outcome = 'unreachable';
    try {
      // his addresses come with the Inbox's node, from the same read of the folder list
      const inbox = placed().find((n) => n.other);
      if (inbox) {
        // asked again: another window may have signed in as another account as the line was drawn
        outcome = alive() ? (await addRule({ mail: s.mail, store, emailId, inboxId: inbox.id, mine: folders.mine, hide: hideShort, now: siteNow, alive })).outcome : 'stale';
      }
    } catch (e) {
      log(`Add rule failed: ${e}`);   // an Error's name and message
    } finally {
      if (adding.get(emailId) === s) adding.delete(emailId);
    }
    if (disposed) return;
    if (ruleLine && ruleLine.emailId === emailId && ruleLineBy === s) {
      const why = RULE_STAYS_OUT[outcome];
      const failed = RULE_FAILED[outcome];
      ruleLine = why ? { emailId, kind: 'out', text: `Rule added. This email stays out: ${why}.`, retry: false }
        : failed ? { emailId, kind: 'failed', ...failed } : null;
    }
    refresh();
    // its tab, if open, at once, as Clear's: only 'in' writes a record, and after any other result it finds nothing new
    threads.recount();
  }

  /** A rule goes (note 611), only while the folder is this window's account's: its rows stay up, without your rule. */
  function removeRule(key) {
    if (ownFolder()) store.removeRule(key);
    refresh();
  }

  /** Email: Needs You Rules: the rules, oldest first; the one picked goes after a yes. */
  async function listRules() {
    if (!ownFolder()) { vscode.window.showInformationMessage(SIGN_IN_FIRST); return; }
    const account = knownAccount;
    const { list, unreadable } = store.rules();
    const items = list.map((r) => ({ label: r.subject, description: r.address, key: r.key }));
    if (!items.length) { vscode.window.showInformationMessage(unreadable ? NO_RULES_READ(unreadable) : NO_RULES); return; }
    const picked = await vscode.window.showQuickPick(items, { matchOnDescription: true });
    if (!picked) return;
    const yes = await vscode.window.showWarningMessage(`Remove the rule for emails from ${picked.description} with the subject "${picked.label}"?`,
      { modal: true }, 'Remove rule');
    // another account meanwhile: the rule asked about isn't this one's
    if (yes === 'Remove rule' && knownAccount === account) removeRule(picked.key);
  }

  // the page's state-screen buttons: Email's own commands, and no other
  const PAGE_COMMANDS = ['pigeon.signIn', 'pigeon.allowMail', 'pigeon.switchTeamsOn', 'pigeon.refresh'];
  function runCommand(id) {
    if (!PAGE_COMMANDS.includes(id)) return undefined;
    // Retry on a note: what failed is read again (the list, a More…, a first read, a search), then Check Now's round
    if (id === 'pigeon.refresh' && shown === 'ready') {
      const node = nodeFor(sel);
      if (sel.key === 'sent' && !sentId) ensureSent(true);
      if (folders.list.state === 'failed') Promise.resolve(inProgress(() => folders.retry('list'))).catch(log);
      else if (node && (node.error === 'more' || node.error === 'read')) Promise.resolve(inProgress(() => folders.retry(node))).catch(log);
    }
    // "Mail wasn't allowed" has Try again, which asks again
    return vscode.commands.executeCommand(id === 'pigeon.refresh' && shown === 'mailRefused' ? 'pigeon.allowMail' : id);
  }

  /** The page's rows, note and More… for the place `sel` shows. A place with nothing yet because its first read
   *  hasn't come back says so where its emails will be: a note marked `loading`, which the page pulses (Sean,
   *  2026-12-14). The reads after, once its emails show, say nothing. */
  function placeOf(ready, inNeeds) {
    const none = { rows: [], more: false, note: null };
    const loading = (text) => ({ ...none, note: { text, retry: false, loading: true } });
    if (!ready) return none;
    const node = nodeFor(sel);
    if (!node) {
      // a folder found gone (a 404) is out of the list: it says so; the search not made yet, or a list not yet read, is coming
      if (sel.key === 'search') return loading('Searching…');
      if (folders.list.state === 'failed' || (sel.key === 'sent' && !sentId && folders.list.state === 'ready')) return { ...none, note: { text: NOTE_LIST, retry: true } };
      return folders.list.state === 'ready' ? { ...none, note: { text: NOTE_READ, retry: false } } : loading('Loading emails…');
    }
    const kind = node.kind === 'search' ? 'search' : 'folder';
    if (node.error === 'read') return { ...none, note: { text: kind === 'search' ? "Couldn't search." : NOTE_READ, retry: true } };
    if (node.error === 'words') return { ...none, note: { text: "Microsoft couldn't search for those words.", retry: false } };
    if (node.rows == null) return loading(kind === 'search' ? 'Searching…' : 'Loading emails…');
    // Needs me (note 611): on a row of an email in the Inbox, in its list (Focused or Other) or a search's, whose
    // thread isn't in Needs you or the fold
    const inbox = placed().find((n) => n.other);
    const ruleable = (m) => !!inbox && m.parentFolderId === inbox.id && !inNeeds.has(m.conversationId);
    const rows = node.rows.map((m) => messageRow(m, { mine: folders.mine, now: now(), hide: hideShort, ruleable: ruleable(m) }));
    if (!rows.length && node.done) return { ...none, note: { text: kind === 'search' ? 'No emails found.' : 'Nothing here.', retry: false } };
    return { rows, more: !node.done, note: node.error === 'more' ? { text: "Couldn't read more.", retry: true } : null };
  }

  function refresh() {
    const checked = store && store.check();
    const lastChecked = checked ? checked.lastChecked : null;
    const ready = shown === 'ready';
    const all = ready && store ? store.emails() : [];
    // Not for you (note 610): a thread whose row's email the run judged to ask nothing of him is in the
    // fold, out of Needs you's count and the badge
    const on = foldOn();
    const records = rowsOf(all, { toYou: toYouOn() }).map((r) => Object.assign({}, r, { fold: foldOf(r, on, all) }));
    const up = records.filter((r) => !r.fold);
    const node = ready ? nodeFor(sel) : null;
    if (ready && sel.key === 'sent' && !sentId) ensureSent();   // a pick that waited for the list
    // the place he picked opens, and is read, now: a folder not found yet opens when the list is read
    if (node) for (const n of openFor(sel)) if (!n.open) folders.opened(n).catch(log);
    if (node && node.name) sel.name = node.name;
    const place = placeOf(ready, new Set(records.map((r) => r.conversationId)));
    const inbox = node && (node.other || node.kind === 'other');
    const pickInfo = sel.key === 'search' ? { key: 'search', kind: 'search', name: node ? node.words : folders.lastWords }
      : { key: sel.key, kind: node && node.kind === 'other' ? 'other' : 'folder', name: sel.name || (node && node.name) || '' };
    // note 320's badge paragraph: if a live check shows VS Code does not surface a hidden view's badge, set it in EmailSidebar.post() instead (shows on first open)
    badgeView.badge = badgeOf(up);
    // Needs you's section: its emails, or one line, "Checking…" (pulsing) until a check has worked, then "Nothing needs
    // you.", which names the rules switched off, with the heading's hover (note 613)
    const off = offSaid(offNames(rulesOff()));
    const nothing = off ? { text: off.empty, title: off.hover, retry: false } : { text: 'Nothing needs you.', retry: false };
    const needsNote = !ready || up.length ? null : lastChecked != null ? nothing : { text: 'Checking…', retry: false, loading: true };
    // his rules (note 611): a row a rule let in says which, and the line says when a rule's file can't be read
    const { list, unreadable } = ownFolder() ? store.rules() : { list: [], unreadable: 0 };
    const rules = new Map(list.map((r) => [r.key, r]));
    const rowOf = (r) => recordRow(r, now(), { tldr: tldrOn(), fold: r.fold, rules });
    sidebar.update({
      view: shown,
      needs: { count: up.length, line: needsYouLine({ lastChecked, retrying, count: up.length, unreadable }),
        rows: up.map(rowOf), folded: records.filter((r) => r.fold).map(rowOf), note: needsNote, off, unreadable },
      quickLinks: QUICK_LINKS,
      folders: ready ? inOrder(folders.list.top).map(({ node: n, depth }) => ({ key: n.id, name: n.name, indent: depth })) : [],
      pick: pickInfo,
      tab: inbox ? sel.tab : null,
      searchBox: { open: box.open, words: folders.lastWords, focus: box.focus },
      ...place,
      ruleLine,
    });
    // Needs you's counts (note 610), while the folder is this window's account's: each thread drawn, judged up or moved
    // down (on the day the verdict was made, on the counts' clock: Ruling 14), and each that left, cleared or answered,
    // from Needs you or the fold; else what was drawn is forgotten
    const drawing = ready && ownFolder(), today = dayOf(now());
    if (drawing) for (const [name, id] of countsOf(lastDrawn, records, new Map(all.map((r) => [r.id, r])), { on, today })) addCount(name, id);
    lastDrawn = drawing ? records : null;
    tldrFiles({ ready, records, lastChecked });
  }

  /** Sign Out and another account: the folders, the search and what the page picked are gone. */
  function forgetFolders() {
    sel = INBOX;
    beforeSearch = sel;
    box.open = false;
    sentId = null;
    ruleLine = null;
    folders.forget();
  }

  function ensureStore() {
    if (store) return store;
    store = createStore({ dir: path.join(configDir, 'email'), now, siteNow, watch: deps.watch });
    // the records written before their subjects and previews were hidden are rewritten, once, before any row is drawn
    clearOnce(path.join(configDir, 'email'), () => {
      try {
        store.rewriteAll((r) => Object.assign({}, r, {
          subject: typeof r.subject === 'string' ? hideShort(r.subject) : r.subject,
          preview: typeof r.preview === 'string' ? hideShort(r.preview) : r.preview,
        }));
      } catch (e) { log(e); throw e; }
    });
    // a reply's outcome, a clear: the tabs show it. Another window's Sign Out or account: this one's are gone too, and
    // its sign-in begins again once the folder names it again
    storeListener = store.onDidChange(() => { accountLeft(); accountBack(); refresh(); threads.recount(); });
    return store;
  }

  // Errors come from Teams' and Email's own modules: told apart by name and status, never by instanceof.
  function onCheckError(e) {
    if (e && e.name === 'SignInNeeded') { flags.lost = true; recompute(); return; }
    if (e && e.name === 'GraphError' && e.status === 403) { flags.cantRead = true; recompute(); return; }
    log(`The check failed: ${(e && e.name) || 'Error'}${e && e.status ? ' ' + e.status : ''}: ${(e && e.message) || e}`);
    retrying = true;
    refresh();
  }

  // A check belongs to the sign-in whose checker made it. When that sign-in is superseded (signed out and in again,
  // another account, the service gone, or another window's Sign Out in the folder) its result changes nothing and it
  // writes nothing more (its alive() says so): the new sign-in waits for it to end, and the same run then goes on with
  // the new checker at once.
  let epoch = 0;          // moves at each sign-in and each drop of the checker
  let signing = null;     // the new sign-in's preparation, while it waits for the old check to end
  let activeCheck = null; // the check in flight, never rejecting
  let knownAccount = null;   // the account this window's sign-in wrote in account.json; null while none is current

  function dropChecker() { epoch++; checker = null; signIn = null; }

  /** The folder's account.json was removed, or names another account: another window signed out, or in as another
   *  account, and wiped the folder. This window does what its own Sign Out does; doing it twice is harmless (R37). */
  function accountLeft() {
    if (knownAccount === null || !store || store.accountId() === knownAccount) return;
    knownAccount = null;
    dropChecker();
    threads.dropAll();
    forgetFolders();
    copies.clearAll();
    faces.clear();
  }

  /** The folder changed: once it names this window's sign-in again (a window signed in again as this account), the
   *  sign-in begins again here, since this window's Teams, still signed in, may never say a word of it. */
  function accountBack() {
    const st = service ? service.state() : null;
    if (stateOf(st) === 'ready' && signInBack(st)) beginSignIn(true);
  }

  async function run() {
    for (;;) {
      if (signing) await signing;
      const mine = checker;
      if (!mine) return;
      const force = forceNext;
      forceNext = false;
      let failure = null;
      let result = null;
      activeCheck = mine.check({ force }).then((r) => { result = r; }, (e) => { failure = { e }; });
      await activeCheck;
      if (mine !== checker) continue;
      if (failure) throw failure.e;
      if (result === 'stale') return;   // its sign-in is over: the next one says what is shown
      retrying = false;
      refresh();
      tldrAfterCheck();   // the rows' TL;DRs (note 630), after every check that ends, checked or skipped
      threads.refresh().catch(log);
      ccRead(mine, signIn).catch(tldrLog);   // the day's CC count (note 610): never holds up a check
      // then his folders, while the view is on screen: queued after the tabs' reads, and never holding up a check
      if (sidebar.visible) folders.round().catch(log);
      return;
    }
  }

  /**
   * The daily CC count (note 610): once a day, across windows, after a check that worked, with no model run: the
   * Inbox's mail since the last read (the start of that read, kept in email/counts/cc-read.json as `{ until }`; 24
   * hours back when it is older, unreadable, not a time or later than now, or missing) that is from people and has him
   * on CC and not in To is counted, by email and by thread. It reads and writes only while `mine`, the check's
   * checker, is still the current one and the folder is this window's account's; the day's turn is then spent, and
   * the next day reads from the same mark. A failure is the caller's to log.
   */
  async function ccRead(mine, sign) {
    const live = () => !disposed && mine === checker && sign === signIn && ownFolder();
    if (!sign || !live() || !counts.once('email.ccRead')) return;
    const file = path.join(configDir, 'email', 'counts', 'cc-read.json');
    const mark = (() => {
      try {
        const until = JSON.parse(fs.readFileSync(file, 'utf8')).until;
        return typeof until === 'string' && /^\d{4}-\d{2}-\d{2}T[\d:.]+Z$/.test(until) ? Date.parse(until) : NaN;
      } catch (e) { return NaN; }
    })();
    const his = new Set((await sign.addresses()).map((a) => String(a).toLowerCase()));
    if (!live()) return;
    const asked = siteNow();
    const since = mark <= asked && mark > asked - DAY_MS ? mark : asked - DAY_MS;
    const read = await sign.mail.inboxSince(new Date(since).toISOString());
    if (!live()) return;
    for (const m of ccOnly(read, his)) {
      addCount('email.cc.email', m.id);
      addCount('email.cc.thread', m.conversationId);
    }
    fs.mkdirSync(path.dirname(file), { recursive: true });
    const tmp = `${file}.${process.pid}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify({ until: new Date(asked).toISOString() }), { mode: 0o600 });
    fs.renameSync(tmp, file);
  }

  const poller = createPoller({
    run, everyMs: CHECK_EVERY_MS, isFocused: () => vscode.window.state.focused, timers: deps.timers,
    onThrottle: (note) => { retrying = !!note; refresh(); }, onError: onCheckError,
  });

  // Needs you, ahead (note 630): after each check that ends, one window (the claims in files decide which) makes the
  // TL;DR of each thread in Needs you whose row's email has none, newest first, one at a time.
  // A run's read that ends a round as the folders' reads do (Microsoft busy, offline, no answer in time, a sign-in that
  // needs him) holds the pass: the round's other runs would each read into it, so none goes until a check ends
  let tldrHeld = false;
  const tldrLog = (e) => { if (!disposed) log(e); };   // the output closes with Email: a run still out says nothing
  const tldrPass = createAheadPass({
    // a claim only while Teams is still signed in as this sign-in's account (the ready check's own look): a Sign Out
    // after that check's last look would find the claims folder made again after its wipe
    claims: createClaims({ dir: path.join(configDir, 'email', 'claims'), now, may: () => signedInAs(knownAccount) }),
    wanted: tldrWanted, ready: tldrReady, run: runTldr, log: tldrLog,
  });

  /** After a check that ends: the hold ends, and the pass goes. It never starts by itself, so a run waiting out its
   *  two or ten minutes goes at the first check after them. */
  function tldrAfterCheck() {
    tldrHeld = false;
    tldrPass.kick().catch(tldrLog);
  }

  /** Teams still signed in as `account`: what Email sees of a Sign Out begun there before its 'forget' comes. */
  function signedInAs(account) {
    const st = service ? service.state() : null;
    return !!st && st.signedIn && (st.accountId || 'unknown') === account;
  }

  /** The threads a TL;DR is wanted for: Needs you's rows while they show and are this sign-in's account's, newest
   *  first, whose row's email has none, or one of another shape (a window of another build may have written it). Each
   *  has that email's id (`through`) and time (`at`: the email that put the thread there, which a verdict judges, note
   *  610) and, as its name, the subject as its record keeps it, hidden. */
  function tldrWanted() {
    if (shown !== 'ready' || !store || store.accountId() !== knownAccount) return [];
    return rowsOf(store.emails(), { toYou: toYouOn() }).filter((r) => !tldrShape(r.tldr)).map((r) => ({
      key: 'email:' + r.conversationId, through: r.id, name: r.subject || '(no subject)', conversationId: r.conversationId,
      at: r.receivedDateTime,
    }));
  }

  /** A thread left unjudged (note 610), counted by why: `email.toYou.unjudged.<why>`, keyed by its email's id. */
  const countUnjudged = (item, why) => addCount(`email.toYou.unjudged.${why}`, item.through);

  // A TL;DR run could go now: the switch on, the view ready and signed in, Teams still signed in as this sign-in's
  // account, nothing held, and the Agents part able to run one. Its command missing (the part off, or not installed)
  // throws or answers nothing: not ready, either way
  async function tldrReady() {
    const can = () => tldrOn() && shown === 'ready' && !!signIn && !tldrHeld && signedInAs(knownAccount);
    if (!can()) return false;
    try {
      const r = await vscode.commands.executeCommand('perch.itemLinesReady');
      // the day's runs used (note 610): with the filter on, each thread waiting on a run stays in Needs you unjudged,
      // and is counted so (once a day, as every count)
      if (r && r.ok !== true && r.cap === true && foldOn()) for (const item of tldrWanted()) countUnjudged(item, 'cap');
      // looked at again: a claim makes the claims folder, which a Sign Out while the answer came has just removed
      return !!(r && r.ok === true) && can();
    } catch (e) { return false; }
  }

  /**
   * One thread's TL;DR: his addresses, then the thread read as its tab reads it, and the emails after his last reply,
   * less junk and deleted ones, hidden, each with its audience, handed to the Agents part with his first address. Its
   * lines, hidden, are kept on the email its row is for, unless the account signed out or changed, the
   * switch went off, or Email stopped, meanwhile, and only if the answer is of the shape this build keeps.
   *
   * Not for you (note 610): with the filter on (foldOn) the run is asked to judge the email the thread's row is for
   * (`through`, marked), with his name beside his address when Microsoft gives one, and its verdict on that email is
   * kept with the lines (verdictOf). A run left unjudged is then counted by why: that email not read whole, no verdict
   * this build keeps, or no run made (no address of his, no lines, not kept, or thrown). One stopped by a Sign Out or a
   * switch meanwhile is his doing, not a failure, and isn't, however it ends (Ruling 9).
   */
  async function runTldr(item) {
    const mine = epoch, account = knownAccount, sign = signIn;
    if (!sign) return { none: 'signed out meanwhile' };   // a Sign Out between the ready check and the claim
    const judge = foldOn();
    // the switch off, a Sign Out (here, in another window, or begun in Teams), another account, or Email stopped:
    // nothing more of it
    const alive = () => tldrOn() && !disposed && mine === epoch && store.accountId() === account && signedInAs(account);
    // counted only while the run is alive and the filter still on, looked at when it is counted
    const unjudged = (why) => { if (judge && foldOn() && alive()) countUnjudged(item, why); };
    const gone = () => ({ none: tldrOn() ? 'signed out meanwhile' : 'switched off' });
    let addresses, name = '', read;
    try {
      // his addresses first, as Teams asks who he is before it reads: a /me that fails, or names none (his replies
      // couldn't be told from the others' emails), costs no read of the thread. His name comes with them, from that /me
      addresses = await sign.addresses();
      if (!addresses.length) { unjudged('failed'); return { none: 'no address of his' }; }
      if (judge) name = await sign.name();
      read = await sign.mail.threadOf(item.conversationId);
    } catch (e) {
      if (endsRound(e)) tldrHeld = true;   // the round's other runs would each read into it: held, as above
      unjudged('failed');
      throw e;
    }
    const messages = tldrMessages(read.messages, new Set(addresses.map((a) => String(a).toLowerCase())), hideShort, item.through);
    if (!messages.length) return { none: 'nothing from others after his last reply' };
    if (!alive()) return gone();   // an account gone while it read: nothing of it is run
    // his name only when judging: without a verdict asked, the run is asked as before
    const me = judge && name ? `${name} (${addresses[0]})` : addresses[0];
    let answer;
    try {
      answer = await vscode.commands.executeCommand('perch.makeItemLines',
        { key: item.key, name: item.name, unit: 'email', kind: 'email', me, messages, judge, part: 'email', trigger: 'reason' });
    } catch (e) { unjudged('failed'); throw e; }
    if (!answer || !Array.isArray(answer.lines)) {
      if (alive()) unjudged('failed');   // refused as he signed out, or switched it off: his doing
      return { none: (answer && answer.none) || 'no answer' };
    }
    if (!alive()) return gone();
    // the Agents part ships apart from Email: an answer is kept only in the shape the folder's TL;DRs are drawn in
    if (!tldrShape(answer)) { unjudged('failed'); return { none: 'an answer of another shape' }; }
    const verdict = judge ? verdictOf(item, answer) : null;
    // not kept (the email counts no more, or a write the folder refuses): the run failed, and the same email is tried
    // again after ten minutes
    const { lines, count, unit, to, at } = answer;
    if (!store.putTldr(item.through, { lines: lines.map((l) => hideShort(l)), count, unit, to, at }, verdict)) {
      unjudged('failed');
      return { none: 'not kept' };
    }
    // asked to judge, and no verdict kept: the email not read whole, or none this build keeps
    if (judge && !verdict) {
      if (answer.unjudged === 'not read') unjudged('notRead');
      else if (answer.unjudged === 'no verdict' || answer.verdict !== undefined) unjudged('noVerdict');
    }
    refresh();   // the row shows it at once, folded if it must be: the folder's watch may come later, or not at all
    return { made: true };
  }

  /**
   * A run's verdict as the record keeps it (note 610): `asks` and `kind` as the Agents part answered them, `for` the
   * time of the email it judged (the item's `at`), and `at` when the answer was made. Null for an answer with no
   * verdict, or one not of the shape this build keeps.
   */
  function verdictOf(item, answer) {
    const v = answer.verdict;
    if (!v || typeof v !== 'object') return null;
    const kept = Object.assign({ asks: v.asks, kind: v.kind, for: item.at, at: answer.at }, answer.by === undefined ? null : { by: answer.by });
    return verdictShape(kept) ? kept : null;
  }

  /**
   * The TL;DRs (note 630) of the threads in Needs you, by conversation id: a thread's is its row's, while the switch is
   * on and the folder is this window's account's; else none. It is kept on the email of the row, so a newer row's
   * email leaves the thread with none until its own run. `rows`: Needs you's rows as a refresh has just read them;
   * without them the folder is read once, when the first thread is asked. Ask, a copy's write and the copies' check at
   * each refresh all ask through one of these, so they can't disagree.
   */
  function tldrLookup(rows = null) {
    let byId = null;
    return (conversationId) => {
      if (!byId) {
        byId = new Map();
        if (tldrOn() && ownFolder()) {
          for (const r of rows || rowsOf(store.emails(), { toYou: toYouOn() })) if (tldrShape(r.tldr)) byId.set(r.conversationId, r.tldr);
        }
      }
      return byId.get(conversationId) || null;
    };
  }

  /** A thread's TL;DR for Ask and a copy's write, by its conversation id, as the folder has it now; or null. */
  function tldrOf(conversationId) { return tldrLookup()(conversationId); }

  /** Whether the folder's records are of this window's sign-in's account: another window may have taken it since. */
  function ownFolder() { return knownAccount !== null && !!store && store.accountId() === knownAccount; }

  /**
   * The TL;DRs in the files an agent reads (note 630), at each refresh: after a change of the folder (this window's or
   * another's), a check, a TL;DR kept, or a switch. An open copy is written again when its TL;DR came, changed or went,
   * as the rows the refresh read have it (while the view isn't ready, as one read of the folder has it, made only for
   * an open copy); and the list of what needs him, once a check has worked, while the view is ready, the copies and
   * the switch are on and the folder is this window's account's, is made, and written when its text changed or its
   * file is gone: Needs you's threads, then the fold's (note 610), each with its kind's words. Neither stops the
   * refresh: a write that fails is logged. Once Email has stopped, neither. `records`: the rows the refresh drew, each
   * with its `fold`.
   */
  function tldrFiles({ ready, records, lastChecked }) {
    if (disposed) return;
    try { if (copies.tldrChanged(tldrLookup(ready ? records : null))) threads.recopy({ front: false }); } catch (e) { log(e); }
    if (!ready || lastChecked == null || !agentFiles() || !tldrOn() || !ownFolder()) return;
    const up = records.filter((r) => !r.fold), fold = records.filter((r) => r.fold);
    // a write that fails is logged by writeList, once till one works
    try {
      copies.writeList(listText(LIST_TITLE, up.map(listEntry), fold.map((r) => Object.assign(listHead(r), { kind: VERDICT_KINDS[r.verdict.kind] })), offNames(rulesOff())));
    } catch (e) { log(e); }
  }

  /** A row's name and ids as the list names them: its subject, hidden as the copies' is, on one line; and its
   *  conversation id on a line of its own, outside the hiding (beside a subject that holds a secret, a long id is
   *  taken for one too). */
  function listHead(r) {
    return { name: oneLine(hideShort(String(r.subject || '(no subject)'))), ids: `conversation id ${oneLine(r.conversationId)}` };
  }

  /** A row in Needs you as the list names it: its name and ids (listHead), and its row's email's sender, time and
   *  preview, hidden, on one line. Its TL;DR's lines are hidden already. */
  function listEntry(r) {
    const from = r.from || {};
    return Object.assign(listHead(r), {
      line: oneLine(hideShort(`${from.name || from.address || ''}, ${stampOf(r.receivedDateTime)}: ${r.preview || ''}`)),
      tldr: tldrShape(r.tldr) ? Object.assign({}, r.tldr, { lines: r.tldr.lines.map(oneLine) }) : null,
    });
  }

  /** A sign-in: the records are of this account or are wiped, and checks are made on this sign-in's token. `named`: it
   *  begins again only because the folder names its account (signInBack), and is made only if the folder still does. */
  function beginSignIn(named = false) {
    const st = service.state();
    if (!st.signedIn) return;
    dropChecker();
    knownAccount = null;   // the folder's account is this sign-in's to write: no other window's change is heard till then
    const mine = epoch;
    const settled = activeCheck || Promise.resolve();
    const made = (async () => {
      await settled;   // nothing of the old sign-in's check may land after the account switch
      if (mine !== epoch) return;
      const id = st.accountId || 'unknown';
      const s = ensureStore();
      // another window signed out, or in as another account, while this one waited, deaf to the folder: it does what
      // accountLeft does, never writes its account back nor wipes the other's records, and checks nothing till the
      // folder names its account again
      if (named && s.accountId() !== id) { threads.dropAll(); forgetFolders(); copies.clearAll(); faces.clear(); return; }
      const account = s.account(id);
      knownAccount = id;
      // another account: the tabs, the folders and the copies hold the other mailbox's mail
      if (account === 'another') { threads.dropAll(); forgetFolders(); copies.clearAll(); faces.clear(); }
      const graph = createGraph({ tokens: service, fetch: deps.fetch || ((...a) => fetch(...a)), now, clock });
      photoGraph = graph;
      const graphMail = createMail({ graph, now });
      // who he is is asked of Graph once for this sign-in, whether a check, a thread tab or a TL;DR's run asks first:
      // his addresses (me), and his name (note 610), from one /me
      let asked = null;
      const whoAmI = () => asked || (asked = graphMail.whoAmI().catch((e) => { asked = null; throw e; }));
      const mail = Object.assign({}, graphMail, { whoAmI, me: () => whoAmI().then((who) => who.addresses) });
      // the check writes only while this sign-in is the current one and the folder's records are still its account's
      checker = createChecker({ mail, store: s, now, siteNow, log, hide: hideShort, alive: () => mine === epoch && s.accountId() === id });
      signIn = { mail, addresses: mail.me, name: () => whoAmI().then((who) => who.name) };
      // his own photo is /me's: the first of his addresses is his mail address
      mail.me().then((own) => { if (mine === epoch && own[0]) faces.setMe(own[0]); }).catch(() => { /* asked again with the next ask */ });
      retrying = false;
      refresh();
      // the same account signing in again after a lost sign-in: its open tabs read at once, not at the next check
      if (account !== 'another') threads.refresh().catch(log);
    })();
    const prepared = made.then(() => { if (signing === prepared) signing = null; });
    signing = prepared;
  }

  /** The view's state for the service's state() `st` (null while none is offered) and Email's own flags. */
  function stateOf(st) {
    return viewState({
      teamsOn: teamsOn(), offered: !!service, signedIn: !!st && st.signedIn, mail: st ? st.mail : 'unknown',
      lost: flags.lost, refused: flags.refused, cantRead: flags.cantRead,
    });
  }

  // Every event recomputes from the service's state(); a reason alone never says what changed.
  function recompute() {
    const st = service ? service.state() : null;
    const next = stateOf(st);
    if (!st || !st.signedIn) dropChecker();
    else if (next === 'ready' && signInBack(st)) beginSignIn(true);
    if (next === shown) return;
    const was = shown;
    shown = next;
    Promise.resolve(vscode.commands.executeCommand('setContext', 'pigeon.state', next)).catch(() => { /* an older VS Code */ });
    if (next === 'ready') poller.start(); else if (was === 'ready') poller.stop();
    refresh();
  }

  /** Whether the sign-in begins again here, with no word from Teams and no checker made or being made: only when the
   *  folder names its account, and this window holds no other account as its own. Else nothing would check till the
   *  next sign-in.
   *  - Teams says signed out for a moment while it reads again a token another window wrote (a sign-in code's), with
   *    no event when the moment is over. A recompute in that moment drops the checker (R38).
   *  - Another window's Sign Out, or its sign-in as another account, dropped it (accountLeft), and a window has since
   *    signed in as this account again, while this window's Teams stayed signed in.
   *  A check of the checker dropped still writes nothing: its alive() is of an earlier epoch (R37). */
  function signInBack(st) {
    if (checker || signing) return false;
    const id = st.accountId || 'unknown';
    if (knownAccount !== null && knownAccount !== id) return false;
    return !!store && store.accountId() === id;
  }

  function release() {
    if (serviceListener) serviceListener.dispose();
    serviceListener = null;
    if (wanting) wanting.dispose();
    wanting = null;
  }

  /** Sign Out: the tabs, the copies and what Email kept about the account are gone. A lost sign-in is not this. The
   *  check in flight is stopped first, so it writes nothing into the wiped folder (R37). */
  function signedOut() {
    dropChecker();
    knownAccount = null;
    threads.dropAll();
    forgetFolders();
    copies.clearAll();
    faces.clear();
    photoGraph = null;
    ensureStore().wipe();
    refresh();
  }

  function setService(value) {
    if (value === service) return;
    release();
    service = value;
    if (service) {
      wanting = service.wantMail();
      serviceListener = service.onDidChange(({ reason }) => {
        if (reason === 'signedIn' || reason === 'mail') { flags.lost = false; flags.refused = false; flags.cantRead = false; }
        if (reason === 'forget') signedOut();
        if (reason === 'signedIn') { beginSignIn(); poller.kick(); }
        recompute();
      });
      beginSignIn();
    }
    recompute();
  }

  // a context without services (a test of its own) never has the offer
  if (context.services) {
    const use = context.services.use('microsoftSignIn');
    subs.push(use, use.onDidChange(setService));
    if (use.value) setService(use.value);
  }

  subs.push(vscode.workspace.onDidChangeConfiguration((e) => {
    if (e.affectsConfiguration(`agenticWorks.${TEAMS_SWITCH}`)) recompute();
    // off means the copies go, and the list of what needs him; on again, the open tabs write theirs, and the list too
    if (e.affectsConfiguration(`email.${AGENT_FILES}`)) { if (agentFiles()) { threads.recopy(); refresh(); } else copies.clearAll(); }
    // the TL;DR switch (note 630), at once: on, the rows, the copies and the list show the TL;DRs kept, and the missing
    // ones are made; off, none, and the list goes. Not for you's filter (note 610) likewise: the threads fold, or come
    // back up, by the verdicts kept, with no run for a verdict alone
    if (e.affectsConfiguration('agents.needsYouTldr') || e.affectsConfiguration('agents.needsYouFilter') || e.affectsConfiguration('agenticWorks.agents')) {
      if (!tldrOn()) copies.dropList();
      refresh(); tldrPass.kick().catch(tldrLog);
    }
    // the rows follow the switch of Needs you's rule at once (note 613), with no check, in the tabs too, and a row it
    // brings back is given its TL;DR
    if (e.affectsConfiguration('email.needsYou')) { refresh(); threads.recount(); tldrPass.kick().catch(tldrLog); }
  }));

  // Agentic Works' keepOn for Teams (src/extension.js), copied: a part cannot reach the host's method. Puts the switch
  // back on at the scope where it was set to false: the value there is removed when the wider one is already true.
  async function switchTeamsOn() {
    const config = vscode.workspace.getConfiguration('agenticWorks');
    const set = config.inspect(TEAMS_SWITCH) || {};
    const T = vscode.ConfigurationTarget;
    const inWorkspace = set.workspaceValue !== undefined;
    const wider = inWorkspace && set.globalValue !== undefined ? set.globalValue : set.defaultValue;
    await config.update(TEAMS_SWITCH, wider === true ? undefined : true, inWorkspace ? T.Workspace : T.Global);
  }

  // Every answer is taken at once, 'allowed' too: Teams says 'mail' only when its own state changed, and another window
  // may have changed it first (R38).
  async function allowMail() {
    if (!service) return;
    const answer = await service.allowMail();
    if (disposed) return;   // Email stopped while it waited (a sign-in code can take minutes): nothing starts again
    if (answer === 'failed') flags.refused = true;
    if (answer === 'allowed') flags.refused = false;
    recompute();
  }

  // The window coming forward: another window may have allowed mail, or signed in or out, which this window's Teams
  // learns when it reads its token again. Its token is read first, so the state taken then is the one now (R38).
  async function cameForward() {
    const asked = service;
    if (asked) { try { await asked.accessToken(); } catch (e) { /* signed out, or offline: the state says which */ } }
    if (asked === service && !disposed) recompute();
  }
  subs.push(vscode.window.onDidChangeWindowState((w) => {
    if (w.focused) cameForward().catch((e) => log(String(e)));
  }));

  const command = (id, fn) => subs.push(vscode.commands.registerCommand(id, fn));
  command('pigeon.switchTeamsOn', switchTeamsOn);
  command('pigeon.signIn', async () => { if (service) await service.signIn(); });
  command('pigeon.allowMail', allowMail);
  // Check Now: a forced check. Under "can't read mail" it clears the 403, so the state becomes ready and the poller's
  // first run is the forced one. In any other state there is nothing to check.
  command('pigeon.refresh', () => {
    if (shown === 'ready') { forceNext = true; poller.kick(); }
    else if (shown === 'cantRead') { forceNext = true; flags.cantRead = false; recompute(); }
  });
  command('pigeon.clear', (row) => { if (row) clear(row.conversationId); });
  command('pigeon.rules', listRules);

  // the copy of the thread in front, for the Agents part: null while its tab is hidden or copies are off
  command('pigeon.activeThreadFile', () => threads.activeFile());
  command('pigeon.openThread', (conversationId) => { if (typeof conversationId === 'string' && conversationId) threads.open(conversationId); });
  command('pigeon.openRow', openMessage);
  subs.push(vscode.window.registerWebviewPanelSerializer(VIEW_TYPE, { deserializeWebviewPanel: async (panel, state) => threads.restore(panel, state) }));

  // What he starts himself (More…, Try again, a search) shows VS Code's progress line at the top of the view; a
  // round's reads, in the background, don't, so that the view doesn't flicker after every check.
  const inProgress = (task) => vscode.window.withProgress({ location: { viewId: 'pigeon.list' } }, task);
  // Search, from the title bar or the Command Palette (the view shown first): the page's box opens, with the last
  // words, and the cursor in it; open already, the cursor goes back in it. Enter there searches (`handlers.search`).
  command('pigeon.search', async () => {
    if (shown !== 'ready') return undefined;
    await vscode.commands.executeCommand('pigeon.list.focus');
    box.open = true; box.focus++;
    refresh();
    return undefined;
  });
  command('pigeon.closeSearch', () => handlers.closeSearch());
  // More… and Try again carry the node they are on; the note on the folders that couldn't be read, 'list'
  command('pigeon.more', (node) => (isNode(node) ? inProgress(() => folders.more(node)) : undefined));
  command('pigeon.retry', (target) => {
    if (target !== 'list' && !isNode(target)) return undefined;
    return inProgress(() => folders.retry(target));
  });

  recompute();

  // tabs closed by a switch-off are opened again when Email is switched on; a closing window keeps them as they are; one
  // left in a window that stayed, as the extensions restarted, comes back in a new tab
  threads.start();

  current = {
    switchOff: () => { switchingOff = true; },
    dispose() {
      disposed = true;   // first: a refresh after this writes neither the list nor a copy (note 630)
      // switched off, nothing keeps the copies, current.email or the list of what needs him up to date: all go
      if (switchingOff) { saved.switchOff(() => threads.closeAll()); copies.clearAll(); } else saved.windowClosing();
      saved.dispose();
      poller.stop();
      tldrPass.dispose();   // a TL;DR run still out keeps nothing and says nothing (disposed), and none goes after it
      dropChecker();   // a sign-in waiting on a check in flight makes nothing once that check ends
      release();
      if (storeListener) storeListener.dispose();
      if (store) store.dispose();
      store = null; storeListener = null; checker = null;
      threads.dispose();
      holder.dispose();
      for (const d of subs.splice(0)) d.dispose();
    },
  };
  context.subscriptions.push({ dispose: () => { if (current) { current.dispose(); current = null; } } });
}

function deactivate() { if (current) current.dispose(); current = null; }

// Asked by a host that switches Email off while the window stays open, just before it does: Email never says no, and
// the stop then closes its tabs, keeping them to open again.
async function confirmStop() { if (current) current.switchOff(); return true; }

// the side bar's view at a start (note 101): the view tells Agentic Works when it shows or hides
const { toldSideBar } = require('./sideBarTell');

module.exports = { activate, deactivate, confirmStop };
