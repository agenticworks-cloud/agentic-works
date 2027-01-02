'use strict';
// jay: Jira Cloud in VS Code. Wires sign-in, the three pollers, the sidebar and the ticket tabs (design 410, "Signing in",
// "Polling", "Settings", "What catches Sean's eye", "How the agent knows the ticket in front").
const vscode = require('vscode');
const fs = require('fs'); const os = require('os'); const path = require('path');
const { SignInNeeded, createApiTokenAuth, createFileAuth, runCommand, oldLockDir: oldLockDirOf } = require('./auth');
const { createHttp } = require('./http');
const { createServerClock } = require('./serverClock');
const { createApi, FIELDS } = require('./api');
const { createPeriods } = require('./periods');
const { createLoader, viewKeyOf } = require('./loader');
const { buildTree, firstName, columnsOf, tipOf } = require('./tree');
const { createEvents } = require('./events');
const { createMirror } = require('./mirror');
const openChat = require('./openChat');
const { createWriter } = require('./writes');
const { createTickets, KEY_RE } = require('./ticket');
const { createAtlassianView } = require('./atlassian');
const { createFrontSignal } = require('./front');
const { Sidebar } = require('./sidebar');
const { createPoller } = require('./poller');
const { createFolders } = require('./folders');
const { createConfluenceSide } = require('./confluenceSide');
const { siteOrigin } = require('./jiraLinks');
const { carryOverSettings, settingKeys } = require('./settingsCarryOver');
const { createNeedsStore } = require('./needsStore');
const { createNeedsCheck, isStop } = require('./needsCheck');
const { offRules, offNames, offSaid } = require('./switches');
const { createCounts } = require('./counts');
const { hideText, holderFor } = require('./secretHide');
const { createCopiesOpen, clearOnce } = require('./copiesOpen');
const { hideRecord, doneTo, mentionOver } = require('./needsYou');

const NEEDS_MS = 2 * 60 * 1000;    // Needs you's poll (note 621)
const SWEEP_MS = 15 * 60 * 1000;   // and its sweep, which re-reads every row's ticket or page
const TREE_MS = 60000;
const TAB_MS = 30000;
const MINE_MS = 300000;
const MINE_FIRST_MIN = 6;
const MINE_MAX_MIN = 7 * 24 * 60;
const WITH_DESCRIPTION = FIELDS + ',description';   // the polls that feed events read it, for description mentions
const NOTE_POLLS = ['tree', 'mine'];   // whose offline or throttle note the sidebar shows
const OFFLINE = 'Offline, retrying';
const THROTTLED = 'Jira is throttling, retrying';
const SIGNED_OUT_HERE = 'Signed out from the Jira view.';
const STOPPED = 'The Jira and Confluence views, and the tickets and pages open in tabs.';
const FRESH_MS = 8000;   // how long a fresh ask for the Connections page waits for Jira: below the root's 10 s (note 110, call 47)
const MODES = new Set(['mine', 'all']);
const SIGNED_OUT = 'jay.signedOut';   // set by Sign Out, cleared by Sign In: a token file alone doesn't sign jay back in
// { fingerprint, accountId, displayName, emailAddress, projects: [{ key, name }] }: who the last sign-in was, and its project
// list (shown at once at the next startup); the list lives inside, so it is never taken for another sign-in's
const LAST_SESSION = 'jay.lastSession';
const LEGACY_PROJECTS = 'jay.lastProjects';   // the list as an older jay kept it, beside the session: ignored, deleted at Sign Out
const PATTERNS = require('../package.json').contributes.configuration.properties['jira.quarter.patterns'].default;
const WRITES = ['saveText', 'addComment', 'editComment', 'setField', 'transition'];
const COMMENT_WRITES = new Set(['addComment']);   // the rest, a comment's edit too, are moves (note 621, rule 2)
const SEARCH_MAX = 20;
const RECENT_MAX = 10;   // the drop-down under the search boxes
const COLUMN_NAMES = ['key', 'summary', 'assignee', 'status', 'type', 'priority', 'due', 'labels', 'estimate'];
const DEFAULT_COLUMNS = ['key', 'summary', 'status'];
const FILE_CHECK_MS = 30000;   // how often a token file that jay is signed out because of is stat'ed, whatever the watcher says
const realTimers = { set: setTimeout, clear: clearTimeout };
const SEARCH_FAILED = 'Jira search failed';
const NOT_SIGNED_IN = { ok: false, kind: 'failed', message: 'Not signed in' };

// Why a token file that Agentic Works keeps has no token to use (note 140), and what he can do about it; undefined for
// any other reason. `app`: who keeps the file, as it says itself
const keptText = (reason, app) => ({
  keyringClosed: "Your sign-in is in the computer's keyring, which is closed. Restart VS Code and enter the keyring's password, or sign in again.",
  storageUnread: "Your sign-in is in VS Code's storage, which can't be read. Restart VS Code, or sign in again.",
  keptElsewhere: `This sign-in is kept by another VS Code on this computer (${app}). Open that one, or sign in here.`,
}[reason]);
function signInText(reason, kind, file, app) {
  const kept = keptText(reason, app);
  if (kept) return kept;
  if (kind === 'envFile' || reason === 'envFile') return `Update the Jira API token in ${file}`;
  if (kind === 'tokenFile') return 'Sign in again with the tool that writes the token file';
  return reason === 'none' || !kind ? 'Sign in to Jira' : 'API token rejected: Jira: Sign In again';
}
function signInFailure(e) {
  if (e instanceof SignInNeeded) return 'the email or API token was rejected';
  if (e && e.name === 'Offline') return "couldn't reach the site";
  if (e && e.name === 'Timeout') return 'the site did not answer in time';
  return (e && e.message) || 'unknown error';
}
// text ~ takes Lucene syntax: its special characters are backslash-escaped, then the result is escaped as a JQL string
const luceneEscape = (q) => q.replace(/[+\-&|!(){}[\]^"~*?:\\/]/g, '\\$&');
const jqlString = (v) => v.replace(/[\\"]/g, '\\$&');
const changedSince = (prev, next) => [...next.index.values()].filter((i) => !prev.index.has(i.key) || prev.index.get(i.key).updated !== i.updated);

let current = null;

/**
 * @param deps for tests: fetch, home (for ~/.cache/agentic-works, ~/.local/share/agentic-works/jira and ~ in the token-file path), now, run (the refresh command), timers,
 *             restoreGraceMs, handOverMs (the waits for VS Code to restore the tabs, and for a tab in front to show it has a
 *             page: savedTabs.js), configDir (Needs you's folder is its jira/needs; else ~/.config/agentic-works), watch
 *             (the folder's watcher)
 * @returns the running extension: dispose() and its state, for tests
 */
function activate(context, deps = {}) {
  const out = vscode.window.createOutputChannel('jay');
  const home = deps.home || os.homedir();
  // the copies at copies/jira and the current files at the top of ~/.cache/agentic-works (shared with the other parts: only
  // Jira's own files are ever deleted there); seen.json and the refresh lock under ~/.local/share/agentic-works/jira
  const cacheDir = path.join(home, '.cache', 'agentic-works');
  const copiesDir = path.join(cacheDir, 'copies', 'jira');
  const dataDir = path.join(home, '.local', 'share', 'agentic-works', 'jira');
  const seenFile = path.join(dataDir, 'seen.json');
  const currentJira = path.join(cacheDir, 'current.jira'), currentConfluence = path.join(cacheDir, 'current.confluence');
  const configDir = deps.configDir || path.join(os.homedir(), '.config', 'agentic-works');   // shared with Agentic Works' other parts
  const now = deps.now || Date.now;
  // what time it is at the site, as its answers tell it: for all that is compared with its tickets' and pages' times (note 621)
  const clock = createServerClock({ now }), siteNow = clock.now;
  const fetchFn = deps.fetch || ((...a) => globalThis.fetch(...a));
  const run = deps.run || runCommand;
  const secrets = context.secrets; const store = context.globalState;
  // jay.* settings were renamed jira.* (Agentic Works): the user's old values, once, at the scopes they were set at
  const settingsLog = (l) => out.appendLine(`[${new Date().toISOString()}] ${l}`);
  carryOverSettings(vscode, store, { from: 'jay', to: 'jira', keys: settingKeys(require('../package.json'), 'jira'), log: settingsLog }).catch((e) => settingsLog(`settings: carry-over failed: ${(e && e.message) || e}`));
  const cfg = (k, d) => vscode.workspace.getConfiguration('jira').get(k, d);
  // Where the token goes and what jay runs: from the user's settings only (the remote's, in a remote window), never a repo's
  // workspace or folder settings. No machine scope in package.json: remote windows would ignore the local value.
  const userCfg = (k, d) => {
    const i = vscode.workspace.getConfiguration('jira').inspect(k) || {};
    const v = i.globalValue !== undefined ? i.globalValue : i.defaultValue;
    return v === undefined ? d : v;
  };
  const isFocused = () => vscode.window.state.focused;
  // for what counts as seen: Agentic Works says too whether that is sure (note 150)
  const isThere = () => vscode.window.state.sure ?? isFocused();
  const expand = (p) => (p === '~' || p.startsWith('~/') ? path.join(home, p.slice(1)) : p);
  const userOut = () => !!store.get(SIGNED_OUT);
  // SignInNeeded from anywhere (a tab, a poll) stops polling; everything else goes to the output channel
  const log = (e) => { if (e instanceof SignInNeeded) needSignIn(e.reason); else out.appendLine(`[${new Date().toISOString()}] ${e && e.stack ? e.stack : e}`); };

  /** For createHttp: whether another sign-in has taken `auth`'s place. Not while there is none, or it was refused as well: a
   *  tab then waits for the next. */
  const replaced = (auth) => () => s.running && s.auth !== auth;

  // gen moves on at every restart, sign-out and SignInNeeded: results of polls from an older one are dropped
  // notes: per poller, { offline, throttle }; account: the accountId last signed in, to notice a different one
  // session: the myself() call of this sign-in; projectsLoad: its project list, which nothing waits for (projectsLoaded once it came).
  // fingerprint: which sign-in this is, never the token. trusted: the account whose cache files may show (the confirmed one, or the
  // remembered one when the fingerprint matched); remembered: the fingerprint matched (and myself hasn't said otherwise), so
  // jay.lastSession's projects are this sign-in's
  const s = { gen: 0, auth: null, api: null, writer: null, me: null, session: null, projects: [], projectsStale: false, account: null,
    projectsLoad: null, projectsLoaded: false, fingerprint: null, trusted: null, remembered: false,
    formOpen: false,   // Jira: Sign In while signed in: the form shows above the tree until a sign-in or Cancel
    running: false, starting: false, error: null, notes: {}, view: null, fresh: false, mineKeys: new Set(), mineOkAt: null, events: null, cleared: false,
    conf: null,   // conf: this sign-in's Confluence (confluenceSide.js), or null
    userSignIn: false };   // this sign-in was made in this window (restart's signIn): it owns Needs you's folder
  const note = () => { for (const k of NOTE_POLLS) { const n = s.notes[k]; if (n && (n.offline || n.throttle)) return n.offline || n.throttle; } return null; };
  const setNote = (poll, kind, text) => { const n = s.notes[poll] || (s.notes[poll] = {}); if (n[kind] === text) return; n[kind] = text; render(); };
  // jay.signedIn: true while jay runs with a sign-in, for Agentic Works' walkthrough step; sent only when it changes
  let signedInKey;
  const setSignedIn = (v) => {
    if (signedInKey === v) return;
    signedInKey = v;
    Promise.resolve(vscode.commands.executeCommand('setContext', 'jay.signedIn', v)).catch(() => { /* an older VS Code */ });
  };
  // The connection's answer for Agentic Works' Connections page (note 110): when its state began, and when Jira last answered, good
  // or bad. jay.connection is a number raised whenever the answer's JSON differs from the last raised.
  const conn = { state: 'unchecked', since: now(), asOf: null, raisedFor: '', number: 0, queued: false };
  function connectionRow() {
    let state = 'unchecked', reason;
    const note = (kind) => NOTE_POLLS.some((k) => s.notes[k] && s.notes[k][kind]);
    if (userOut()) { state = 'signedOut'; reason = SIGNED_OUT_HERE; }
    else if (s.running) {
      if (note('throttle')) { state = 'throttled'; reason = THROTTLED; }
      else if (note('offline')) { state = 'offline'; reason = OFFLINE; }
      else if (s.me && conn.asOf !== null) state = 'connected';
    } else if (!s.starting && s.error) { state = 'signedOut'; reason = s.error; }
    if (state !== conn.state) { conn.state = state; conn.since = now(); }
    const row = { id: 'jira', state };
    if (state === 'connected') {
      const email = s.me.emailAddress || (s.auth && s.auth.email && s.auth.email()) || s.me.displayName;
      let host = ''; try { host = new URL(s.auth.siteUrl()).host; } catch (_) { /* no site known */ }
      if (email) row.who = host ? `${email} on ${host}` : email;
    } else if (state !== 'unchecked') row.stopped = STOPPED;
    if (reason) row.reason = reason;
    row.since = conn.since;
    if (conn.asOf !== null) row.asOf = conn.asOf;
    const confNote = state === 'connected' && conf.note();
    if (confNote) row.notes = [confNote];
    return row;
  }
  // asked after every change of what the row is made of (render, an answer from Jira); one raise for the changes of one tick
  function signalConnection() {
    if (conn.queued) return;
    conn.queued = true;
    Promise.resolve().then(() => {
      conn.queued = false;
      const json = JSON.stringify(connectionRow());
      if (json === conn.raisedFor) return;
      conn.raisedFor = json;
      return vscode.commands.executeCommand('setContext', 'jay.connection', ++conn.number);
    }).catch(() => { /* an older VS Code */ });
  }
  function markAnswer() { conn.asOf = now(); signalConnection(); }
  // whether the root has the Connections page (checked against its commands, as pull-requests' handoff does); cleared when extensions change
  let rootCommands = null, hasConnectionsPage = false;
  const rootHas = async (id) => {
    if (rootCommands === null) {
      try { rootCommands = new Set(await vscode.commands.getCommands(true)); } catch (_) { rootCommands = new Set(); }
    }
    return rootCommands.has(id);
  };
  const showConnectionsLink = async () => { rootCommands = null; hasConnectionsPage = await rootHas('agenticWorks.connections'); render(); };
  /** Signs in to Jira again while signed in, for a permission this sign-in lacks: by the root, with the tool that writes the
   *  token file, and without it as Jira: Sign In does. Ends once that has. */
  const signInAgain = async () => {
    const [id, ...how] = await rootHas('agenticWorks.jiraSignIn') ? ['agenticWorks.jiraSignIn', { force: true }] : ['jay.signIn'];
    await vscode.commands.executeCommand(id, ...how);
  };
  const me = { accountId: null, displayName: null };   // the tabs hold this object; it is filled in at each sign-in

  // The tabs, loader and mirror live as long as the extension; they reach the current sign-in through these.
  const apiRef = new Proxy({}, { get: (_, k) => (...a) => { if (!s.api) throw new SignInNeeded('none'); return s.api[k](...a); } });
  const writerRef = { pending: (k) => !!s.writer && s.writer.pending(k) };
  // every write takes the ticket key first; one that went through answers the ticket's Needs you row at once
  for (const k of WRITES) {
    writerRef[k] = (...a) => {
      if (!s.writer) return Promise.resolve(NOT_SIGNED_IN);
      return Promise.resolve(s.writer[k](...a)).then((r) => {
        if (r && r.ok === true) needs.answered('jira', String(a[0]), { comment: COMMENT_WRITES.has(k) });
        return r;
      });
    };
  }
  const eventsRef = { seen: (k) => { if (s.events) s.events.seen(k); }, save: () => { if (s.events) { s.events.save(); render(); } } };

  const sidebar = new Sidebar(context.extensionUri, context.services);
  sidebar.setBadge(0);   // the webview view carries no badge: Needs you's is the hidden view's (note 621)
  // Needs you (note 621): what waits on him, in a folder of records every window shares. Its badge is a hidden, always
  // empty tree view's, so it shows from the window's start, before the sidebar is ever opened; VS Code adds up the
  // badges of a container's views, so the sidebar's own view carries none.
  const badgeView = vscode.window.createTreeView('jay.badge', { treeDataProvider: { getChildren: () => [], getTreeItem: (e) => e } });
  context.subscriptions.push(badgeView);
  // What the secret rules find is hidden in the copies agents read and in what the sidebar keeps (note 721). The service
  // is the Agents part's; a context without services (a test of its own) hides with the short placeholder.
  const secretUse = context.services ? context.services.use('secretValues') : undefined;
  if (secretUse) context.subscriptions.push(secretUse);
  const holder = holderFor(secretUse);
  const hideShort = (t) => hideText(t, { exceptions: holder.hiding().exceptions });
  const needsStore = createNeedsStore({ dir: path.join(configDir, 'jira', 'needs'), watch: deps.watch });
  // the records written before their texts were hidden are rewritten, once, before any row is drawn from them
  clearOnce(path.join(configDir, 'jira', 'needs'), () => {
    try { needsStore.rewriteAll((r) => hideRecord(r, hideShort)); } catch (e) { log(e); throw e; }
  });
  let needsView = { rows: [], count: 0, checked: false };
  const confluenceOn = () => cfg('confluence.enabled', true) !== false;
  // signedIn: the window shows an account (the sidebar shows the section only then); off: what is said of the switches
  const needsState = () => ({ ...needsView, signedIn: !!(s.running || s.starting),
    off: offSaid(offNames(offRules(cfg), { confluenceOn: confluenceOn() })) });
  // Needs you's counts (note 610), by day: the rows its rules let in and how they leave, and the watched count
  const counts = createCounts({ dir: path.join(configDir, 'jira', 'counts'), now });
  const needs = createNeedsCheck({
    store: needsStore, now: siteNow, log, counts, confluenceOn, off: () => offRules(cfg), hideSecrets: hideShort,
    // the tickets' own lines and Mentions follow the records too (note 621, "One alert"), so all of it is drawn again
    onView: (v) => {
      needsView = { rows: v.rows, count: v.count, checked: v.checked };
      badgeView.badge = v.badge;
      render();
    },
  });
  const newEvents = () => createEvents({ file: seenFile, now: siteNow, doneTo: (key) => doneTo(needs.record('jira:' + key)) });
  const loader = createLoader({ api: apiRef, cacheDir: path.join(copiesDir, 'cache'), now, fields: WITH_DESCRIPTION });
  // one list of the copies this window shows, for the tickets' and the pages' mirrors: each instance writes the whole file
  const copiesOpen = createCopiesOpen({ part: 'jira', dir: deps.copiesOpenDir || (deps.home ? path.join(deps.home, 'copies-open') : undefined) });
  const mirror = createMirror({ dir: copiesDir, currentFile: currentJira, seenFile, enabled: () => cfg('agentFiles', true) !== false, browseUrl: (k) => apiRef.browseUrl(k), holder, open: copiesOpen, log });
  const periods = createPeriods({ api: apiRef, store, cfg, now });
  // one perch.frontChanged for what the ticket tabs, the Atlassian view and the page tabs change in one tick
  const frontChanged = createFrontSignal(vscode);
  const tickets = createTickets({ services: context.services, frontChanged, vscode, extensionUri: context.extensionUri, workspaceState: context.workspaceState, restoreGraceMs: deps.restoreGraceMs, handOverMs: deps.handOverMs, api: apiRef, writer: writerRef, mirror, events: eventsRef,
    getIndex: () => (s.view ? s.view.index : new Map()), me, isFocused: isThere, log, hide: hideShort, keepFile: (k) => atlassian.keeps(k), signedOut: userOut, canRead: () => s.running,
    // a tab's read (its open, the tabs' 30-second poll) feeds Needs you as observe() does
    onComments: (issue, comments) => { if (me.accountId) needs.fromComments(issue, comments, me.accountId); },
    // Confluence is created below; these reach it lazily (design 420, "In Jira tickets")
    confluence: new Proxy({}, { get: (_, k) => (...a) => conf.confluence[k](...a) }), siteUrl: () => conf.siteUrl(), openPage: (u) => conf.openPage(u), linkRules: () => linkRules() });
  // jira.ticketView: the one way a click in the sidebar opens a ticket (design 410, "Which view opens a ticket")
  const atlassian = createAtlassianView({ vscode, tickets, mirror, frontChanged, view: () => cfg('ticketView', 'jay'), timers: deps.timers || realTimers,
    markSeen: (k) => { eventsRef.seen(k); eventsRef.save(); }, isFocused: isThere, log, now });
  // Confluence (design 420): the page tabs, tree, Mentions and My pages, with pollers of their own
  const conf = createConfluenceSide({ services: context.services, vscode, extensionUri: context.extensionUri, workspaceState: context.workspaceState, restoreGraceMs: deps.restoreGraceMs, handOverMs: deps.handOverMs, s, me, store, cfg, sidebar, fetch: fetchFn, copiesDir, currentConfluence, now, clock, isFocused, isThere, frontChanged,
    timers: deps.timers, log, hide: hideShort, holder, copiesOpen, render: () => render(), needSignIn: (r) => needSignIn(r), signedOut: userOut, signedOutElsewhere: () => signedOutElsewhere(),
    ensureSession: () => ensureSession(), replaced, searchUsers: (q) => apiRef.users(q), signInAgain, linkRules: () => linkRules(),
    // a comment from a page tab answers the page's Needs you row; the probe's answer lets the Needs you poll read Confluence
    onWrote: (pageId) => needs.answered('conf', pageId, { comment: true }), onReady: () => needsPoller.kickAfter(),
    mentionOver: (hit, found) => mentionOver(needs.record('conf:' + hit.pageId), hit, found) });

  // Copies written before they were hidden go, once (the copy files only: seen.json and the cache stay); then the copies
  // no window shows any more (a window that died with tabs open), before any tab loads
  clearOnce(copiesDir, () => { try { mirror.clearFiles(); conf.wipe(); } catch (e) { log(e); throw e; } });
  try {
    const copies = [];
    for (const [sub, ext] of [['issues', '.jira'], ['pages', '.confluence']]) {
      let names = []; try { names = fs.readdirSync(path.join(copiesDir, sub)); } catch (_) { /* none */ }
      for (const n of names) if (n.endsWith(ext)) copies.push(path.join(copiesDir, sub, n));
    }
    copiesOpen.sweep(copies);
  } catch (e) { log(e); }

  /** The 5 most recently picked project keys, newest first (globalState jay.recentProjects). */
  const recentProjects = () => { const r = store.get('jay.recentProjects'); return Array.isArray(r) ? r.filter((k) => typeof k === 'string').slice(0, 5) : []; };
  // ---- the view: project, period and mode as stored. The period is a quarter, sprint or fix version (jira.period, see
  // periods.js; a current sprint can be picked among the quarters too); its default ('current') follows today's quarter or
  // the active sprint. No key until a sprint/version list loads.
  function choice() {
    const project = store.get('jay.project') || null;
    const p = periods.select(project);
    return { ...p, project, mode: store.get('jay.mode') === 'all' ? 'all' : 'mine', key: project && p.period ? viewKeyOf(project, p.period) : null };
  }

  /** jira.columns, checked: known names only, no repeats, in the user's order, and summary always present. */
  function columns() {
    const v = cfg('columns', DEFAULT_COLUMNS);
    if (!Array.isArray(v)) return DEFAULT_COLUMNS.slice();
    const out = [];
    for (const c of v) if (COLUMN_NAMES.includes(c) && !out.includes(c)) out.push(c);
    if (!out.includes('summary')) out.splice(out.includes('key') ? out.indexOf('key') + 1 : 0, 0, 'summary');
    return out;
  }

  function render() {
    const c = choice();
    const v = s.me && s.view && s.view.key === c.key ? s.view : null;
    // "Loading tickets…" on the page: no view for this key on screen yet, and the tree poll will load one
    const treeLoading = !!((s.running || s.starting) && c.key && !v);
    const tree = v ? buildTree({ epics: v.epics, children: v.children, meId: me.accountId, mode: c.mode, placeholders: cfg('placeholderAssignees', []) }) : { groups: [], others: false };
    const events = {};
    // "new epic" in quarter mode; "new in this period" for the members of a sprint or version view
    const members = v && v.members ? new Set(v.members) : null;
    const mark = (n) => {
      const r = s.events.rollup(n); const newEpic = (members ? members.has(n.key) : n.kind === 'epic') && s.events.state(n.key).newEpic;
      if (r.mention || r.bold || newEpic) events[n.key] = { mention: r.mention, bold: r.bold, newEpic };
      n.children.forEach(mark);
    };
    if (s.events && v) for (const g of tree.groups) g.nodes.forEach(mark);
    // a ticket in a folder that isn't in the tree is marked for its own mentions and comments
    const shown = folders.state();
    if (s.events) for (const { key } of Object.values(shown).flatMap((f) => f.items || [])) {
      const e = s.events.state(key);
      if (!events[key] && (e.mention || e.comment)) events[key] = { mention: e.mention, bold: true, newEpic: false };
    }
    // the account line: the address alone (Sean, 2026-12-25); its tooltip says which sign-in it is
    const signedIn = s.running || s.starting, who = signedIn && s.me ? s.me.emailAddress || (s.auth.email && s.auth.email()) || s.me.displayName : null;
    sidebar.update({
      signedIn, error: s.error, note: note(),
      account: signedIn && !s.me ? 'Signing in…' : who, accountTip: who ? `Signed in as ${who} (${s.auth.describe()})` : null,
      // quarters/quarter: the period picker's choices and value, whatever the period kind
      projects: s.projects, project: c.project, recentProjects: recentProjects(), quarters: c.choices, quarter: c.id, periodKind: c.kind, periodNote: c.note,
      folders: shown, mode: c.mode, groups: tree.groups, others: tree.others, events, columns: columns(), loading: !!(s.running && c.project && !c.period), treeLoading,
      ...conf.state(),
      // the sign-in form: with no token file; shown while signed out, or above the tree once Jira: Sign In asked for it
      signInForm: !userCfg('signIn.tokenFile', ''), formOpen: !!s.formOpen, site: userCfg('site', ''),
      connections: hasConnectionsPage,
      needs: needsState(),
    });
    signalConnection();
  }

  /** The cached view for key, only if the account jay trusts wrote it (none trusted yet: none shown). */
  const cachedView = (key) => (key && s.trusted ? loader.cached(key, s.trusted) : null);

  /** The view on screen now: the cached one for a new project or quarter, shown at once; the tree poll then loads it in full. */
  function switchView() {
    const { key } = choice();
    if (!s.view || s.view.key !== key) { s.view = cachedView(key); s.fresh = false; }
    render();
    treePoller.kick();
  }

  // ---- sign-in
  // Agentic Works' keeper, which renews a token file it keeps (note 140); undefined where there is none
  const signInsUse = context.services ? context.services.use('signIns') : undefined;
  if (signInsUse) context.subscriptions.push(signInsUse);
  const signIns = () => signInsUse && signInsUse.value;
  // a fault of its own shows only as offline, so the log says it; the same one again, at each poll, says nothing new
  let lastFault = null;
  const keeperFault = (fault, asked) => {
    if (fault && fault !== lastFault) log(`sign-in: the token file's keeper failed when asked ${asked}: ${fault}`);
    lastFault = fault;
  };
  /** Who keeps this sign-in's token file, or '' when it isn't kept, or there is none. */
  const keptBy = (auth) => (auth && auth.keptBy ? auth.keptBy() : '');

  async function buildAuth() {
    const file = userCfg('signIn.tokenFile', '');
    if (file) return createFileAuth({ file: expand(file), refreshCommand: userCfg('signIn.refreshCommand', '') || null, lockDir: dataDir, oldLockDir: oldLockDirOf(home), run, now, signIns, keeperFault });
    const email = await secrets.get('jay.email'); const token = await secrets.get('jay.apiToken'); const site = userCfg('site', '');
    return email && token && site ? createApiTokenAuth({ site, email, token }) : null;
  }

  /** Which sign-in this is: the token file's path as written, or the site and email of an API token. Never the token. */
  async function fingerprintOf() {
    const file = userCfg('signIn.tokenFile', '');
    if (file) return 'file:' + file;
    return 'token:' + userCfg('site', '') + '|' + ((await secrets.get('jay.email')) || '');
  }
  const lastSession = () => { const v = store.get(LAST_SESSION); return v && typeof v === 'object' ? v : null; };
  /** The remembered sign-in's project list. */
  const lastProjects = () => { const l = lastSession(); const r = l && l.projects; return Array.isArray(r) ? r.filter((p) => p && typeof p.key === 'string') : []; };
  /** The project keys jay.projectKeys gives: the loaded list, else the remembered one; none when signed out. */
  const projectKeys = () => (s.running ? (s.projectsLoaded ? s.projects : s.remembered ? lastProjects() : []).map((p) => p.key) : []);
  /** What jay.linkRules answers, and the ticket and page tabs' render messages carry (note 411). */
  const linkRules = () => {
    const site = s.running ? siteOrigin(conf.siteUrl()) : null;
    return { site, pages: !!site && conf.canShowPages(), projects: projectKeys() };
  };

  /** The account this sign-in is. Someone else than before: what jay holds in memory was theirs (seen.json on disk is this machine's and stays). */
  function becomeAccount(accountId) {
    if (s.account && s.account !== accountId) {
      Object.assign(s, { view: null, fresh: false, mineKeys: new Set(), mineOkAt: null, events: newEvents() });
      conf.forget();
    }
    s.account = accountId;
  }

  /** Who this is: once per sign-in. The polls wait for this only; the project list follows without blocking them. */
  function ensureSession() {
    if (!s.session) {
      const api = s.api;
      const p = s.session = (async () => {
        const who = await api.myself();
        if (s.api !== api) return;
        markAnswer();
        // another account than the remembered one: its project list was that account's
        if (s.remembered && s.account !== who.accountId) { s.remembered = false; if (!s.projectsLoaded) s.projects = []; }
        becomeAccount(who.accountId);
        s.me = who; Object.assign(me, who); s.trusted = who.accountId;
        s.writer = createWriter({ api, meId: who.accountId, now: siteNow });
        conf.onSession(who);
        // Needs you: a sign-in made here owns the folder (another account's records go); a restored one claims only a
        // folder that names no account. His rows show while it is his.
        if (s.userSignIn) needs.signedIn(who.accountId); else { needs.claim(who.accountId); needs.show(who.accountId); }
        const projects = s.projectsLoaded ? s.projects : s.remembered ? lastProjects() : [];
        store.update(LAST_SESSION, { fingerprint: s.fingerprint, accountId: who.accountId, displayName: who.displayName || null, emailAddress: who.emailAddress || null,
          projects: projects.map((x) => ({ key: x.key, name: x.name })) });
        render();
        loadProjects();
        tickets.resumeWaiting();
      })();
      p.catch(() => { if (s.session === p) s.session = null; });
    }
    return s.session;
  }

  /** The projects this sign-in can browse, in the background; remembered for the next startup. A failure tries again at the next tree poll. */
  function loadProjects() {
    if (s.projectsLoad) return;
    const api = s.api;
    const p = s.projectsLoad = api.projects().then((projects) => {
      if (s.api !== api) return;
      s.projectsLoad = null; s.projectsLoaded = true;
      s.projects = projects;
      // kept with the session it belongs to: the one myself confirmed for this sign-in
      const l = lastSession();
      if (l && l.fingerprint === s.fingerprint && s.me && l.accountId === s.me.accountId) store.update(LAST_SESSION, { ...l, projects: projects.map((x) => ({ key: x.key, name: x.name })) });
      render();
    }, (e) => {
      if (s.api !== api) return;
      if (s.projectsLoad === p) s.projectsLoad = null;
      s.projectsStale = true;
      if (!(e && (e.name === 'Offline' || e.name === 'Timeout'))) log(e);
    });
  }

  /** The project's current sprints, which the picker lists after the quarters: in the background, as the tree needs none. A
   *  failure tries again at the next tree poll; one for an older sign-in says nothing about this one. */
  function listSprints(project) {
    const g0 = s.gen;
    periods.listSprints(project).then((fetched) => { if (fetched && g0 === s.gen) render(); },
      (e) => { if (g0 === s.gen && !(e && (e.name === 'Offline' || e.name === 'Timeout'))) log(e); });
  }

  function stopAll() { s.gen++; for (const p of [...pollers, ...needsPollers]) p.stop(); folders.stop(); conf.stop(); stopFileCheck(); }

  /**
   * Builds the sign-in from the settings and secrets, and polls if there is one. { signIn: true }: a sign-in made in this
   * window (Sign In, the form, a sign-in setting changed, the root's Sign In), whose account owns Needs you's folder once
   * myself() says who it is; a sign-in restored at the window's start, or a token file renewed, only claims a folder
   * that names no account, so two editors on two accounts don't empty each other's. `first()` comes before the sign-in
   * is read, while the view shows that it is starting: what it resolves to, if anything, is why he has to sign in.
   */
  async function restart({ signIn = false, first = null } = {}) {
    stopAll();
    periods.signedInAgain();
    const g0 = s.gen;
    // nothing of the last sign-in shows until this one says who it is
    Object.assign(s, { running: false, starting: true, auth: null, api: null, writer: null, me: null, session: null, error: null, notes: {}, view: null, fresh: false,
      projects: [], trusted: null, remembered: false, conf: null, userSignIn: signIn });
    setSignedIn(false);
    Object.assign(me, { accountId: null, displayName: null });
    render();
    watchTokenFile();
    const lost = first && await first();
    const auth = userOut() || lost ? null : await buildAuth();
    const fingerprint = auth ? await fingerprintOf() : null;
    if (g0 !== s.gen) return;
    s.starting = false;
    if (!auth) { s.error = userOut() ? null : lost || signInText('none'); needs.hide(); render(); startFileCheck(); return; }
    s.auth = auth; s.api = createApi(createHttp({ auth, fetch: fetchFn, now, clock, replaced: replaced(auth) }), auth); s.cleared = false;
    conf.build(auth);
    Object.assign(s, { fingerprint, projectsLoad: null, projectsLoaded: false, projectsStale: false });
    if (!s.events) s.events = newEvents();
    // the same sign-in as last time: show who it was, its projects and the cached tree now; myself() confirms it in the background
    const last = lastSession();
    if (last && last.fingerprint === fingerprint && typeof last.accountId === 'string') {
      becomeAccount(last.accountId);
      const who = { accountId: last.accountId, displayName: last.displayName || null, emailAddress: last.emailAddress || null };
      s.me = who; Object.assign(me, who); s.trusted = who.accountId; s.remembered = true;
      s.projects = lastProjects();
      s.view = cachedView(choice().key);
    }
    s.running = true;
    setSignedIn(true);
    // Needs you: the remembered account's rows at once; another sign-in's only once myself() says who it is
    if (s.remembered) { needs.claim(me.accountId); needs.show(me.accountId); } else needs.hide();
    render();
    for (const p of [...pollers, ...needsPollers]) p.start();
    folders.start(); conf.start();
  }

  function needSignIn(reason) {
    if (!s.running) return;
    s.starting = false;
    stopAll();
    s.running = false; s.error = signInText(reason, s.auth && s.auth.kind, userCfg('signIn.tokenFile', ''), keptBy(s.auth));
    needs.hide();   // a lost sign-in keeps the records, for when it is back; Sign Out empties them (signOutHere)
    setSignedIn(false);
    render();
    startFileCheck();
  }

  // File watching is unreliable for files outside the workspace and over Remote-SSH: while signed out because of the token file,
  // its mtime and size are also checked every 30 s, and a change since the sign-out (or the file appearing) restarts.
  const timers = deps.timers || realTimers;
  let fileCheck = null;   // { timer, sig, file }
  function stopFileCheck() { if (fileCheck && fileCheck.timer !== null) timers.clear(fileCheck.timer); fileCheck = null; }
  const sigOf = (file) => fs.promises.stat(file).then((st) => `${st.mtimeMs}:${st.size}`, () => null);
  function startFileCheck() {
    stopFileCheck();
    const setting = userCfg('signIn.tokenFile', '');
    if (!setting || s.running || s.starting || userOut()) return;
    const check = fileCheck = { timer: null, sig: undefined, file: expand(setting) };
    const arm = () => { if (fileCheck === check) check.timer = timers.set(tick, FILE_CHECK_MS); };
    const tick = async () => {
      check.timer = null;
      const sig = await sigOf(check.file);
      if (fileCheck !== check) return;
      if (check.sig === undefined) check.sig = sig;
      if (sig !== check.sig) { stopFileCheck(); restart().catch(log); return; }
      arm();
    };
    // the baseline is the file as it is at the sign-out
    sigOf(check.file).then((sig) => { if (fileCheck === check && check.sig === undefined) check.sig = sig; });
    arm();
  }

  let watcher = null, watched = '';
  function watchTokenFile() {
    const file = userCfg('signIn.tokenFile', '') ? expand(userCfg('signIn.tokenFile', '')) : '';
    if (file === watched) return;
    if (watcher) watcher.dispose();
    watcher = null; watched = file;
    if (!file) return;
    watcher = vscode.workspace.createFileSystemWatcher(new vscode.RelativePattern(vscode.Uri.file(path.dirname(file)), path.basename(file)));
    // the auth re-reads the file by itself when it changes; signed out because of it, jay tries again. While it is
    // starting, a file that is still kept is the keeper's own write, asked for as he signs in, which goes on with it
    // (note 140); anything else is a new sign-in, which counts at once, and as his own where he is signing in here
    const changed = () => {
      const own = s.starting && keptBy(createFileAuth({ file }));
      if (!s.running && !own && !userOut()) restart({ signIn: s.starting && s.userSignIn }).catch(log);
    };
    watcher.onDidChange(changed); watcher.onDidCreate(changed);
  }

  /** A Sign Out made in the view, cleared: the token file is heeded again (its watch and its 30 s check). Done by a sign-in
   *  checked good, and by the root's Connections page before the token file's tool signs in (jay.refresh { signIn: true };
   *  note 110, calls 28 and 29). */
  const clearSignOut = () => store.update(SIGNED_OUT, undefined);

  /** What the view is to say when `e`, which this sign-in failed with, means that he has to sign in; else null. */
  const lostText = (e, auth) => (e instanceof SignInNeeded ? signInText(e.reason, auth.kind, userCfg('signIn.tokenFile', ''), keptBy(auth)) : null);

  const whoIs = (auth) => createApi(createHttp({ auth, fetch: fetchFn }), auth).myself();
  /** Checks a sign-in with myself(); on success clears the signed-out flag. Returns null, or why it failed (never the
   *  token): of a token file what the view would say, as only the form has an email and an API token to speak of. */
  async function check(auth) {
    try { await whoIs(auth); }
    catch (e) { return (auth.kind !== 'apiToken' && lostText(e, auth)) || signInFailure(e); }
    await clearSignOut();
    return null;
  }

  /** Signs in with a token file: its sign-in is tried again, errors as a notification (the sidebar shows a button, not
   *  the form). `view`: by the view's own button, which goes on to the sign-in of the tool that writes the file where he
   *  has to sign in (note 410). jay.signIn never does: the root runs that where it knows no tool for the file, and the
   *  two would call each other for ever. */
  async function signInTokenFile({ view = false } = {}) {
    const auth = await buildAuth(), tool = view && await rootHas('agenticWorks.jiraSignIn');
    if (tool || keptBy(auth)) { await restart({ signIn: true, first: () => tryTokenFile(auth, tool) }); return; }
    const why = await check(auth);
    if (why) { vscode.window.showErrorMessage(`jay couldn't sign in: ${why}`); return; }
    await restart({ signIn: true });
  }

  /** Before the restart of a Refresh or a Check all: has the keeper renew a token file it keeps. Resolves to what the
   *  view is to say when he has to sign in, else to null: offline signs nobody out, so the part goes on then. */
  async function renewKept() {
    const auth = await buildAuth();
    return keptBy(auth) ? auth.renewNow().then(() => null, (e) => lostText(e, auth)) : null;
  }

  /** The same while signed in, before the requests of a Refresh or a Check all: a poll would only hear that the keeper
   *  waits out a gap. Why there is no token is for those requests to find out and say, as at any other time. Resolves
   *  to whether this is still the sign-in: a Sign Out or another one meanwhile has the say. */
  async function renewedHere() {
    const g0 = s.gen;
    await s.auth.renewNow().catch(() => { /* the requests say it */ });
    return g0 === s.gen;
  }

  /**
   * Before the restart of a Sign In with a token file: renewed where Agentic Works keeps it, then checked as any other.
   * Resolves to what the view is to say when he has to sign in, else to null: offline signs nobody out, so the part
   * goes on then. A second click, a Sign Out or a changed setting meanwhile has the say, and this one's outcome is
   * dropped. `tool`: when he has to sign in, he does so with the tool that writes the file, through the root.
   */
  async function tryTokenFile(auth, tool) {
    const g0 = s.gen;
    let failed = null;
    try { await auth.renewNow(); if (g0 === s.gen) await whoIs(auth); } catch (e) { failed = e; }
    if (g0 !== s.gen) return null;
    if (!failed) { await clearSignOut(); return null; }
    const lost = lostText(failed, auth);
    if (!lost || !tool) { vscode.window.showErrorMessage(`jay couldn't sign in: ${lost || signInFailure(failed)}`); return lost; }
    await clearSignOut();   // or what the tool writes wouldn't be heeded
    // not waited for: it ends only once he has signed in, and until then the view says why he has to
    if (g0 === s.gen) Promise.resolve(vscode.commands.executeCommand('agenticWorks.jiraSignIn', { force: true })).catch(log);
    return lost;
  }

  let pendingSite = null;   // the jira.site value Sign In is writing: its settings change needn't restart again
  let signingIn = false;    // a form sign-in is being checked: a second submit waits for it
  /**
   * Signs in with an API token: the sidebar form's submit, and any other caller. Checks the site's shape, then the email and
   * token with Jira, and only then stores them and restarts.
   * @returns null on success, else the message for the form (never containing the token)
   */
  async function signInWith({ site, email, token }) {
    const str = (v) => (typeof v === 'string' ? v.trim() : '');
    const url = str(site).replace(/\/+$/, ''); const mail = str(email); const tok = str(token);
    if (!url || !mail || !tok) return 'Fill in the site URL, email and API token.';
    if (!/^https:\/\/[^/\s]+$/i.test(url)) return 'The site URL must look like https://yourcompany.atlassian.net';
    const why = await check(createApiTokenAuth({ site: url, email: mail, token: tok }));
    if (why) return `Couldn't sign in: ${why.split(tok).join('…')}`;
    await secrets.store('jay.email', mail);
    await secrets.store('jay.apiToken', tok);
    if (userCfg('site', '') !== url) { pendingSite = url; await vscode.workspace.getConfiguration('jira').update('site', url, true); }
    s.formOpen = false;
    await restart({ signIn: true });
    return null;
  }

  /**
   * The form's sign-in, answering what is wrong: the sidebar form's submit and the jay.signInWith command share it.
   * @returns null once signed in, else the message (never containing the token)
   */
  async function signInFromForm(m) {
    if (userCfg('signIn.tokenFile', '')) return 'Jira signs in with its token file (jira.signIn.tokenFile).';
    if (signingIn) return 'A sign-in is already being checked.';
    signingIn = true;
    try { return (await signInWith(m)) || null; } catch (e) { log(e); return "Couldn't sign in: unknown error"; } finally { signingIn = false; }
  }

  /** The sidebar form's submit: the answer goes back to the form, never with the token. */
  async function submitSignIn(m) {
    if (signingIn || userCfg('signIn.tokenFile', '')) return;
    const error = await signInFromForm(m);
    sidebar.reply({ type: 'signInResult', ok: !error, error: error || null });
  }

  /** Jira: Sign In. A token file: tries it again, as before. Otherwise the form in the Jira view, its first empty field focused. */
  async function signIn() {
    if (userCfg('signIn.tokenFile', '')) return signInTokenFile();
    if (s.running || s.starting) { s.formOpen = true; render(); }   // signed in: the form opens above the tree, to sign in again
    await Promise.resolve(vscode.commands.executeCommand('workbench.view.extension.jay')).catch(() => { /* no such view container */ });
    sidebar.focusSignIn();
  }

  /** This window's part of a sign-out: stop, close the tabs, forget what is in memory, delete Jira's own files in ~/.cache/agentic-works and seen.json. */
  function signOutHere() {
    // stop everything that could write under ~/.cache/agentic-works or ~/.local/share/agentic-works/jira first, so nothing re-creates a file once it is cleared
    stopAll();
    // Needs you: Sign Out, here or in another window, empties the shared folder (a lost sign-in keeps it: needSignIn)
    try { needsStore.wipe(); } catch (e) { log(e); }
    tickets.disposeAll(); atlassian.clear(); conf.signOut();
    Object.assign(s, { running: false, starting: false, auth: null, api: null, writer: null, me: null, session: null, events: null, view: null, fresh: false,
      projects: [], trusted: null, remembered: false, mineKeys: new Set(), mineOkAt: null, error: null, notes: {}, cleared: true });
    setSignedIn(false);
    Object.assign(me, { accountId: null, displayName: null });
    mirror.clearAll(); periods.clear();
    needs.hide();   // it draws the view too: with no tree left, no line lights again for want of its record
    render();
  }

  async function signOut() {
    signOutHere();
    await store.update(SIGNED_OUT, true);
    await store.update(LAST_SESSION, undefined);
    await store.update(LEGACY_PROJECTS, undefined);
    await secrets.delete('jay.email');
    await secrets.delete('jay.apiToken');
  }
  /** Signed out in another window (its flag is shared through globalState): sign out here too, once. */
  function signedOutElsewhere() { if (userOut() && !s.cleared) { signOutHere(); return true; } return false; }

  // ---- the polls
  /** After an await: false if the poll belongs to an older sign-in (and, after a sign-out, wipes what it may have cached). */
  function live(g0) {
    if (g0 === s.gen) return true;
    if (s.cleared) { mirror.clearAll(); conf.wipe(); }
    return false;
  }
  const mineOf = (issues) => issues.filter((i) => i.assignee && i.assignee.accountId === me.accountId).map((i) => i.key);

  async function observe(issues, g0, mineKeys) {
    for (const i of issues) {
      const { comments } = await s.api.comments(i.key);
      if (!live(g0)) return false;
      s.events.observe(i, comments, { meId: me.accountId, mineKeys });
      needs.fromComments(i, comments, me.accountId);   // Needs you judges what this read already has
    }
    if (issues.length) needs.render();   // now, not when the folder is heard: a mention he has answered lights no line
    return true;
  }

  async function pollTree() {
    const g0 = s.gen;
    await ensureSession();
    if (!live(g0)) return;
    if (s.projectsStale) { s.projectsStale = false; loadProjects(); }   // in the background: the tree doesn't wait for it
    for (;;) {
      // the sprint or version list first (cached for 15 minutes); a refusal falls back to quarters inside periods.js.
      // A project picked meanwhile needs its own list: its kick was dropped while this poll ran.
      const project = store.get('jay.project') || null;
      const fetched = await periods.ensure(project);
      if (!live(g0)) return;
      if ((store.get('jay.project') || null) !== project) continue;
      if (fetched) render();
      listSprints(project);
      const c = choice();
      if (!c.project || !c.key) { render(); return; }
      const patterns = cfg('quarter.patterns', PATTERNS);
      let prev = s.view && s.view.key === c.key ? s.view : null; let view, changed;
      if (prev && s.fresh) ({ view, changed } = await loader.refresh(prev, { patterns }));
      else {
        if (!prev && (prev = cachedView(c.key))) { s.view = prev; render(); }
        view = await loader.load({ project: c.project, period: c.period, patterns, owner: s.trusted });
        changed = prev ? changedSince(prev, view) : null;   // a first load only sets each ticket's baseline
      }
      if (!live(g0)) return;
      if (choice().key !== c.key) continue;   // another project or quarter was picked meanwhile
      const mineKeys = new Set([...s.mineKeys, ...mineOf([...view.index.values()])]);
      if (changed === null) for (const i of view.index.values()) s.events.observe(i, [], { meId: me.accountId, mineKeys });
      else if (!(await observe(changed, g0, mineKeys))) return;
      s.events.observeEpics(view.key, view.members || view.epics.map((e) => e.key));
      s.events.save();
      if (choice().key !== c.key) continue;
      s.view = view; s.fresh = true;
      render();
      return;
    }
  }

  async function pollTabs() {
    const g0 = s.gen;
    await ensureSession();
    if (!live(g0)) return;
    await tickets.refreshVisible();
    if (live(g0)) await atlassian.refreshFront();
  }

  async function pollMine() {
    const g0 = s.gen;
    await ensureSession();
    if (!live(g0)) return;
    // the window reaches back to the last poll that succeeded (+1 min), so a slow unfocused cycle misses nothing. One later
    // than now, on a clock put right since, says nothing
    const t = siteNow(), since = s.mineOkAt === null ? -1 : t - s.mineOkAt;
    const minutes = since < 0 ? MINE_FIRST_MIN : Math.min(Math.ceil(since / 60000) + 1, MINE_MAX_MIN);
    const found = await s.api.search(`assignee = currentUser() AND updated >= "-${minutes}m"`, { fields: WITH_DESCRIPTION });
    if (!live(g0)) return;
    // its answer tells the time. When that wasn't `t`, the minutes may not have reached back to the last poll, and the next
    // one goes on from there still
    const knew = Math.abs(siteNow() - t) < 60000;
    s.mineKeys = new Set(found.map((i) => i.key));
    const mineKeys = new Set([...s.mineKeys, ...(s.view ? mineOf([...s.view.index.values()]) : [])]);
    if (!(await observe(found, g0, mineKeys))) return;
    s.events.save();
    if (knew) s.mineOkAt = t;
    render();
  }

  /** Throttling and offline go back to the poller, which backs off; SignInNeeded stops all three. How a poll from an older
   *  sign-in ends says nothing about this one: its late 401 signed him out of the new one. */
  const guarded = (name, fn) => async () => {
    if (signedOutElsewhere()) return;
    const g0 = s.gen;
    try {
      await fn();
      if (g0 !== s.gen) return;
      setNote(name, 'offline', null);
      markAnswer();
    } catch (e) {
      if (g0 !== s.gen) return;
      if (e && e.name === 'Offline') setNote(name, 'offline', OFFLINE); else markAnswer();   // Jira answered, if badly
      if (e instanceof SignInNeeded) return needSignIn(e.reason);
      throw e;
    }
  };
  const addPoller = (name, fn, everyMs) => createPoller({ run: guarded(name, fn), everyMs, isFocused, timers: deps.timers,
    onThrottle: (text) => setNote(name, 'throttle', text), onError: log });
  const treePoller = addPoller('tree', pollTree, TREE_MS);
  const pollers = [treePoller, addPoller('tab', pollTabs, TAB_MS), addPoller('mine', pollMine, MINE_MS)];

  // Needs you's poll and sweep (note 621): started, stopped and refreshed with the three above. Each read checks that
  // this sign-in is still the one it began under. Confluence is read once the probe says it is there; while it is still
  // probing (or off, or not there), the poll reads Jira alone, which moves only Jira's "since"; Confluence's waits for
  // a poll that reads it, which the probe's answer runs at once (onReady).
  const needsArgs = (g0) => ({ api: s.api, conf: s.conf && s.conf.available === true ? s.conf.api : null, meId: me.accountId, alive: () => g0 === s.gen });
  async function pollNeeds() {
    const g0 = s.gen;
    await ensureSession();
    if (!live(g0)) return;
    // the poll goes by the time at Jira (needsCheck.js), which any answer tells, a refusal too: this computer's clock may
    // have been put right, or wrong, since the last one. What would stop the poll stops it here
    try { await s.api.myself(); } catch (e) { if (isStop(e) || !live(g0)) throw e; log(e); }
    await needs.poll(needsArgs(g0));   // nothing, once the sign-in is another
  }
  async function sweepNeeds() {
    const g0 = s.gen;
    await ensureSession();
    if (!live(g0)) return;
    await needs.sweep({ ...needsArgs(g0), litPages: conf.litPages });
    // the watched count (note 610): once a 15-minute slot across windows, after a sweep that didn't throw
    if (live(g0) && counts.once('jira.watched.' + Math.floor(now() / 900000))) await needs.watched(needsArgs(g0));
  }
  const needsPoller = addPoller('needs', pollNeeds, NEEDS_MS);
  const needsPollers = [needsPoller, addPoller('sweep', sweepNeeds, SWEEP_MS)];

  /** A ticket as the page's rows take it, outside the tree: one of Jira's results, or in a folder. */
  const itemOf = (i) => ({
    key: i.key, summary: i.summary, who: firstName(i.assignee), ...columnsOf(i), ...tipOf(i, me.accountId, cfg('placeholderAssignees', [])),
    status: i.status && i.status.category === 'new' ? null : (i.status && i.status.name) || null,
    mine: !!i.assignee && i.assignee.accountId === me.accountId,
  });
  // Assigned to me and Filed by me, above the pickers: an open one is read as often as the tree
  const folders = createFolders({ store, ensureSession, search: (jql, o) => s.api.search(jql, o), addPoller: (name, run) => addPoller('folder.' + name, run, TREE_MS), itemOf, render });

  // ---- the page
  /** The sidebar's search of all of Jira. Any failure is only an error reply: sign-in, pollers and the note stay as they are. */
  async function searchJira(m) {
    if (typeof m.query !== 'string' || m.query.length < 3 || m.query.length > 200 || typeof m.id !== 'number') return;
    const { id, query } = m;
    const api = s.api;
    if (!api) { sidebar.reply({ type: 'searchResults', id, query, error: SEARCH_FAILED }); return; }
    try {
      const upper = query.trim().toUpperCase();
      // a key-like query (DEMO-12, but also UTF-8) is looked up on its own: `OR key = X` fails the whole search when X doesn't exist
      const byKey = KEY_RE.test(upper) ? api.issue(upper).catch((e) => { if (e && (e.status === 404 || e.status === 400)) return null; throw e; }) : null;
      const jql = `text ~ "${jqlString(luceneEscape(query))}" ORDER BY updated DESC`;
      const [found, hit] = await Promise.all([api.search(jql, { fields: FIELDS, max: SEARCH_MAX }), byKey]);
      const all = hit ? [hit, ...found.filter((i) => i.key !== hit.key)] : found;
      sidebar.reply({ type: 'searchResults', id, query, items: all.slice(0, SEARCH_MAX).map(itemOf) });
    } catch (e) {
      sidebar.reply({ type: 'searchResults', id, query, error: SEARCH_FAILED });
    }
  }

  /** The tickets Sean viewed last, anywhere (Jira's own history). If Jira can't say, the ones opened in VS Code, from jay's own record. */
  async function recentJira(m) {
    if (typeof m.id !== 'number') return;
    const { id } = m;
    try {
      if (!s.api) throw new Error('signed out');
      const found = await s.api.search('issuekey in issueHistory() ORDER BY lastViewed DESC', { fields: 'summary,lastViewed', max: RECENT_MAX });
      const ms = (v) => { const t = Date.parse(v); return Number.isFinite(t) ? t : null; };
      sidebar.reply({ type: 'recentResults', id, items: found.slice(0, RECENT_MAX).map((i) => ({ key: i.key, summary: i.summary, at: ms(i.lastViewed) })) });
    } catch (e) {
      const index = s.view ? s.view.index : new Map();
      const mine = s.events ? s.events.recent(RECENT_MAX) : [];
      sidebar.reply({ type: 'recentResults', id, fallback: true,
        items: mine.map(({ key, at }) => { const i = index.get(key); return { key, summary: i ? i.summary : '', at }; }) });
    }
  }

  /** A project in the list; before this sign-in's list has come, also one remembered from the last, or the current one. */
  const knownProject = (key) => typeof key === 'string' && (s.projects.some((p) => p.key === key)
    || (!s.projectsLoaded && ((s.remembered && lastProjects().some((p) => p.key === key)) || key === store.get('jay.project'))));

  /** A Needs you row clicked: the ticket, or the page (at its comment when the row is one). Opening answers nothing. */
  function openNeeds(key) {
    if (typeof key !== 'string' || !s.running) return;
    if (key.startsWith('jira:')) {
      const k = key.slice(5).trim().toUpperCase();
      if (KEY_RE.test(k)) atlassian.open(k).catch(log);
    } else if (key.startsWith('conf:')) {
      const id = key.slice(5);
      if (!/^\d+$/.test(id)) return;
      const row = needsView.rows.find((r) => r.key === key);
      conf.pages.open(id, row && row.commentId ? { commentId: row.commentId } : {}).catch(log);
    }
  }

  sidebar.onMessage((m) => {
    if (m.type === 'needsOpen') { openNeeds(m.key); return; }
    // the button on a ticket's or page's row that opens its Claude chat, as its tab's does (note 224); `row` is the
    // row's own name in the page
    if (m.type === 'claudeChat') {
      if (typeof m.row !== 'string') return;
      const spec = KEY_RE.test(m.key) ? openChat.ticketSpec(m, { hide: hideShort }) : /^\d+$/.test(m.id) ? conf.chatSpec(m) : null;
      if (spec) sidebar.sayUnder(m.row, openChat.open(vscode, spec));
      return;
    }
    if (m.type === 'needsClear') {
      // with the time its row showed: what came in since isn't covered (needsCheck.js, clear)
      if (typeof m.key === 'string' && /^(jira|conf):/.test(m.key) && typeof m.at === 'string' && Date.parse(m.at)) needs.clear(m.key, m.at);
      return;
    }
    if (conf.message(m)) return;
    if (m.type === 'connections') { Promise.resolve(vscode.commands.executeCommand('agenticWorks.connections', { row: 'jira' })).catch(log); return; }
    if (m.type === 'signIn') { (userCfg('signIn.tokenFile', '') ? signInTokenFile({ view: true }) : signIn()).catch(log); return; }
    if (m.type === 'signInForm') { submitSignIn(m); return; }
    if (m.type === 'signInCancel') { s.formOpen = false; render(); return; }
    if (m.type === 'open') {
      const key = typeof m.key === 'string' ? m.key.trim().toUpperCase() : '';
      if (KEY_RE.test(key) && s.running) atlassian.open(key).catch(log);
      return;
    }
    if (m.type === 'search') { searchJira(m); return; }
    if (m.type === 'recent') { recentJira(m); return; }
    if (m.type === 'setFolder') { folders.set(m.name, m.open); return; }
    if (m.type === 'moreFolder') { folders.more(m.name); return; }
    if (m.type === 'setMode') { if (MODES.has(m.mode)) { store.update('jay.mode', m.mode); s.fresh = false; switchView(); } return; }
    if (m.type === 'setProject') { if (knownProject(m.key)) { store.update('jay.project', m.key); store.update('jay.recentProjects', [m.key, ...recentProjects().filter((k) => k !== m.key)].slice(0, 5)); switchView(); } return; }
    // setQuarter is the older name of setPeriod; either is checked against the picker's current choices
    if (m.type === 'setPeriod' || m.type === 'setQuarter') { if (periods.choose(store.get('jay.project') || null, m.id)) switchView(); }
  });

  function onSettings(e) {
    const own = pendingSite !== null && userCfg('site', '') === pendingSite;   // Sign In wrote it and restarts by itself
    if (own) pendingSite = null;
    if (e.affectsConfiguration('jira.signIn') || (e.affectsConfiguration('jira.site') && !own)) restart({ signIn: true }).catch(log);
    if (e.affectsConfiguration('jira.quarter') || e.affectsConfiguration('jira.period')) { s.fresh = false; switchView(); }
    if (e.affectsConfiguration('jira.placeholderAssignees') || e.affectsConfiguration('jira.columns')) render();
    if (e.affectsConfiguration('jira.agentFiles') && cfg('agentFiles', true) === false) mirror.clearFiles();
    conf.settings(e);
    // rows follow Confluence's switch and the rules' at once, with no poll
    if (e.affectsConfiguration('jira.confluence') || e.affectsConfiguration('jira.needsYou')) needs.render();
  }

  /** The view's Refresh, and the root's. { signIn: true } (only the root's Connections page passes it, for its Sign In with
   *  a tools row that keeps the token file) first clears a Sign Out made in the view, so the restart reads the file. A
   *  token file that Agentic Works keeps is renewed first, where that is due (note 140). Any other sign-in waits for
   *  nothing. */
  async function refresh(opts) {
    if (opts && opts.signIn === true) await clearSignOut();
    if (!s.running) { if (!userOut()) await restart({ signIn: !!(opts && opts.signIn === true), first: renewKept }); return; }
    s.projectsStale = true; periods.markStale();
    if (keptBy(s.auth) && !(await renewedHere())) return;
    for (const p of [...pollers, ...needsPollers]) p.kick();
    folders.kick(); conf.kick(true);
  }

  /** One request to Jira for the Connections page's Check all; never signs back in a sign-out made in the view. He
   *  asked for it himself, so a kept token file is renewed first, as by Refresh. */
  async function askJira() {
    if (userOut()) return;
    try {
      const was = s.running;
      if (!was) { if (s.starting) return; await restart({ first: renewKept }); if (!s.running) return; }
      else if (keptBy(s.auth) && !(await renewedHere())) return;
      await (was ? s.api.myself() : ensureSession());
      for (const k of NOTE_POLLS) setNote(k, 'offline', null);
      markAnswer();
    } catch (e) {
      if (e && e.name === 'Replaced') return;   // he signed in again meanwhile: Jira has said nothing to that one here
      if (e instanceof SignInNeeded) needSignIn(e.reason);
      if (e && e.name === 'Offline') setNote('tree', 'offline', OFFLINE); else markAnswer();   // Jira answered, if badly
    }
  }
  /** The answer to jay.connectionState: { fresh: true } asks Jira first (up to 8 s); a plain ask answers from what jay last heard,
   *  and kicks the pollers (not waited for) when that is older than their poll. Never throws. */
  async function connectionState(opts) {
    try {
      if (opts && opts.fresh === true) {
        let timer;
        await Promise.race([askJira(), new Promise((r) => { timer = setTimeout(r, FRESH_MS); })]).finally(() => clearTimeout(timer));
      } else if (s.running && !userOut() && (conn.asOf === null || now() - conn.asOf > TREE_MS)) for (const p of pollers) p.kick();
    } catch (e) { log(e); }
    try { return { rows: [connectionRow()] }; } catch (e) { log(e); return { rows: [{ id: 'jira', state: 'unchecked' }] }; }
  }

  let switchingOff = false;   // confirmStop said yes: dispose closes the tabs
  function dispose() {
    stopAll();
    setSignedIn(false);
    if (watcher) watcher.dispose();
    watcher = null;
    stopFileCheck();
    // a window closing: the tabs stay, VS Code disposes the panels itself, and the serializer restores them after a reload.
    // Switched off with the window open (Agentic Works): they close, and are kept to open again when jay is switched on.
    if (switchingOff) { tickets.switchOff(); conf.switchOff(); mirror.dropCurrent(); } else { tickets.windowClosing(); conf.windowClosing(); }
    tickets.dispose(); atlassian.dispose(); conf.dispose(); sidebar.dispose();
    needs.dispose(); needsStore.dispose();
  }

  context.subscriptions.push(
    vscode.window.registerWebviewViewProvider('jay.sidebar', toldSideBar(context, 'jay.sidebar', sidebar), { webviewOptions: { retainContextWhenHidden: true } }),
    // focus kicks the Needs you poll too, but not its sweep, which re-reads every row
    vscode.window.onDidChangeWindowState((w) => { if (w.focused) { for (const p of pollers) p.kick(); needsPoller.kick(); folders.kick(); conf.kick(false); } }),
    vscode.workspace.onDidChangeConfiguration(onSettings),
    // Sign Out in another window deletes the shared secrets after setting the flag
    secrets.onDidChange((e) => { if (e && (e.key === 'jay.email' || e.key === 'jay.apiToken')) signedOutElsewhere(); }),
    vscode.extensions.onDidChange(() => { showConnectionsLink().catch(log); }),
    // { signIn: true }: the root's Connections page, signing in with the tool that keeps the token file (refresh, above)
    vscode.commands.registerCommand('jay.refresh', (opts) => refresh(opts)),
    // for the Connections page in Agentic Works: one row, never throwing; { fresh: true } asks Jira first
    vscode.commands.registerCommand('jay.connectionState', (opts) => connectionState(opts)),
    vscode.commands.registerCommand('jay.signIn', () => signIn()),
    // for the Get started page in Agentic Works: the form's sign-in as a command; the answer is null or the message, never the token
    vscode.commands.registerCommand('jay.signInWith', (m) => signInFromForm(m || {})),
    vscode.commands.registerCommand('jay.signOut', () => signOut()),
    vscode.commands.registerCommand('jay.focusSearch', () => sidebar.focusSearch()),
    // after jay saw the Atlassian page fail and routed clicks to its own view: Sean signed in again there (design 410)
    vscode.commands.registerCommand('jay.useAtlassianView', () => atlassian.useAgain()),
    vscode.commands.registerCommand('jay.activeIssueFile', () => (cfg('agentFiles', true) === false ? tickets.noFile('agent files off') : atlassian.frontFile() || tickets.frontFile())),
    // for other extensions (perch): open a ticket as a sidebar click does; the project keys loaded for this sign-in
    vscode.commands.registerCommand('jay.openTicket', async (key) => {
      const k = typeof key === 'string' ? key.trim().toUpperCase() : '';
      if (!KEY_RE.test(k) || !s.running) return false;
      try { await atlassian.open(k); } catch (e) { log(e); }
      return true;
    }),
    vscode.commands.registerCommand('jay.projectKeys', projectKeys),
    // for every part's links (note 411): the site's origin, whether page links open here, and the known projects
    vscode.commands.registerCommand('jay.linkRules', linkRules),
    // for perch: open a Confluence link in jay (false: open the browser), which links are jay's, and the page in front's file
    vscode.commands.registerCommand('jay.openPage', (url) => conf.openPage(url)),
    vscode.commands.registerCommand('jay.siteUrl', () => conf.siteUrl()),
    vscode.commands.registerCommand('jay.activePageFile', () => conf.activePageFile()),
    // for perch (note 224, *A tab that read an item*): the Open chat spec of the ticket or page a copy of jay's holds, a
    // .jira or .confluence file under ~/.cache/agentic-works/copies/jira, or current.jira or current.confluence at the top of
    // ~/.cache/agentic-works, as its Ask would send it; null for any other file. Only its head is read
    vscode.commands.registerCommand('jay.itemChatOfFile', (file) => {
      if (typeof file !== 'string' || !file) return null;
      const abs = path.resolve(file), rel = path.relative(copiesDir, abs);
      const inCopies = !!rel && !rel.startsWith('..') && !path.isAbsolute(rel) && /\.(jira|confluence)$/.test(abs);
      if (!inCopies && abs !== path.resolve(currentJira) && abs !== path.resolve(currentConfluence)) return null;
      try {
        const fd = fs.openSync(abs, 'r');
        try { const b = Buffer.alloc(4096); return openChat.specOfFile(b.toString('utf8', 0, fs.readSync(fd, b, 0, b.length, 0))); } finally { fs.closeSync(fd); }
      } catch (_) { return null; }
    }),
    out,
  );

  conf.title();
  // Needs you from the folder at once, for the account jay trusted last, so the badge shows before any request
  const last = lastSession();
  if (last && typeof last.accountId === 'string' && !userOut()) needs.show(last.accountId); else needs.render();
  render();
  showConnectionsLink().catch(log);
  restart().catch(log);
  tickets.restoreSaved(); conf.restoreSaved();
  current = { dispose, state: s, pollers, switchOff: () => { switchingOff = true; } };
  return current;
}

function deactivate() { if (current) current.dispose(); current = null; }

/** Asked by a host that switches jay off while the window stays open (Agentic Works), just before it does: jay never says no,
 *  and the stop then closes its tabs, keeping the list of them to open again when it is switched on. */
async function confirmStop() {
  if (current) current.switchOff();
  return true;
}

// the side bar's view at a start (note 101): the view tells Agentic Works when it shows or hides
const { toldSideBar } = require('./sideBarTell');

module.exports = { activate, deactivate, confirmStop };
