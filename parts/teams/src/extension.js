'use strict';
// chirp: Microsoft Teams in VS Code. Wires sign-in (design 311), Graph, the pollers, the sidebar and the conversation tabs.
const vscode = require('vscode');
const fs = require('fs'); const os = require('os'); const path = require('path'); const crypto = require('crypto');
const { createAuth, createTokenFileAuth, CHIRP_CLIENT_ID, claims, calendarIn, presenceIn, signInApp, adminConsentLink, clientIdProblem, tenantProblem, SignInNeeded, Offline, SignInCancelled, SignInFailed } = require('./auth');
const { createEditorAuth } = require('./editorAuth');
const { createDeviceCodeAuth } = require('./deviceCode');
const { createGraph, GraphTimeout } = require('./graph');
const api = require('./api');
const { createPoller } = require('./poller');
const { createStatus } = require('./status');
const { createChatNames } = require('./chatNames');
const model = require('./model');
const { createMentionState, scanChannelMentions } = require('./mentions');
const { createNeedsStore } = require('./needsStore');
const { createNeedsCheck } = require('./needsCheck');
const { offRules, offNames, offSaid } = require('./switches');
const { fromPerson, hideRecord, tldrMessages, lastOfHis, marksOf, beneath, letsGo, rowRecord, reasonOf, nameCalls, tldrOf: recordTldr, later, readTo, mentionOver, lateBy, clearedAll } = require('./needsYou');
const { createClaims, createAheadPass, listText, stampOf, tldrShape, verdictShape } = require('./ahead');
const { createCounts } = require('./counts');
const { Sidebar } = require('./sidebar');
const { createFaces } = require('./faces');
const { createMirror, oneLine } = require('./mirror');
const openChat = require('./openChat');
const { hideText, holderFor } = require('./secretHide');
const { htmlToText, textToHtml } = require('./html');
const { createCopiesOpen, clearOnce } = require('./copiesOpen');
const { Conversations, VIEW_TYPE } = require('./conversation');
const { ASK_EVERY_MS, ASK_SOON_MS } = require('./jiraLinks');
const { createSavedTabs } = require('./savedTabs');
const { createSignInService } = require('./signInService');
const { carryOverSettings, settingKeys } = require('./settingsCarryOver');
const { readMeetings, dayBounds, remindBounds, onDay, chatIdFromJoinUrl, mayChat, meetingView, CALENDAR_MS } = require('./calendar');
const { readInvitation } = require('./invitation');
const { createCalendarTab, VIEW_TYPE: CALENDAR_VIEW } = require('./calendarTab');
const { createNewMeeting, canCreate, readRoomAnswers } = require('./newMeeting');
const { createTimeOff } = require('./timeOff');
const { createTimeOffNews } = require('./timeOffNews');
const { createReminderStore } = require('./reminderStore');
const { createReminderHost } = require('./reminderHost');
const { bellOf } = require('./reminders');

const CHAT_LIST_MS = 30000;
const CHAT_NAMES_MS = 2 * 60 * 1000;   // how often the list of chat names is looked at, and how long after a start first
const CHECK_PARALLEL = 4;
const LISTS_KEY = 'chirp.lists';
const OPEN_TABS_KEY = 'chirp.openTabs.v1';   // workspaceState: the conversation tabs open in this workspace (savedTabs.js)
const CHANNELS_WANTED = 'chirp.channelsWanted';
const MAIL_WANTED = 'chirp.mailWanted';
const CALENDAR_WANTED = 'chirp.calendarWanted';   // Calendars.Read was granted once (note 313), as MAIL_WANTED
const PRESENCE_WANTED = 'chirp.presenceWanted';   // Presence.Read.All likewise (note 331)
const STATUS_NOT_NOW = 'chirp.statusNotNow';   // the sidebar's offer to show people's status was put away
const STATUS_MS = 60000;
const USER_SIGNED_OUT = 'chirp.userSignedOut';   // shared by windows, kept across reloads: only Sign In clears it
const NO_TOKEN_FILE = 'Set teams.signIn.tokenFile to the token file to use.';
const LOST = 'Signed out: sign in again';
const UNREACHABLE = "Couldn't reach Microsoft. Check the connection and sign in again.";
const TEAMS_MS = 1800000;
const MENTIONS_MS = 60000;
const MARK_TRIES = 3;   // a chat he cleared, marked read in Teams: when Teams is too busy or can't be reached (note 620)
const OFFLINE = 'Offline, retrying';
const FRESH_MS = 8000;   // a fresh connection answer waits this long for Microsoft: below the root's 10 s (note 110, calls 23, 47)
const STOPPED = "The Teams view's chats and channels.";
const LIST_TITLE = 'Needs you in Teams: the chats and channels waiting on you now, newest first. Written by chirp.';
const chatKey = (id) => 'chat:' + id;
// throttled, Microsoft out of reach, or the sign-in lost: every read after it fails alike, so a poll's reads stop
const stopsReads = (e) => !!e && (e.status === 429 || e.status === 503 || e.name === 'Offline' || e.name === 'GraphTimeout' || e.name === 'SignInNeeded');
// a sign-in that ended this way may have met Microsoft's "Need admin approval" page, which chirp can't see on either path
const HINT_KINDS = new Set(['declined', 'expired', 'consent']);
const SIGN_IN_KEYS = ['method', 'tokenFile', 'clientId', 'tenant'];
const expandHome = (p) => (p && p.startsWith('~') ? path.join(os.homedir(), p.slice(1)) : p);

let current = null;

/**
 * @param deps for tests: cacheDir (Agentic Works' cache folder: the copies are in copies/teams, and current.teams and needs-you.teams at its top; else ~/.cache/agentic-works), photosDir (the photos' folder; else the extension's global storage + /photos), copiesOpenDir, fetch, watchFile, unwatchFile, setInterval, clearInterval, secrets, sleep, clientId,
 *             restoreGraceMs, handOverMs, configDir (Needs you's folder is its teams/needs; else ~/.config/agentic-works), now, watch,
 *             setTimeout and clearTimeout (the pollers' timers, Today's midnight one and the Jira link rules' first asks)
 * @returns the running extension: refresh(), dispose(), and its parts for the later wiring
 */
function activate(context, deps = {}) {
  const out = vscode.window.createOutputChannel('chirp');
  const log = (e) => out.appendLine(`[${new Date().toISOString()}] ${e && e.stack ? e.stack : e}`);
  // chirp.* settings were renamed teams.* (Agentic Works): the user's old values, once, at the scopes they were set at
  carryOverSettings(vscode, context.globalState, { from: 'chirp', to: 'teams', keys: settingKeys(require('../package.json'), 'teams'), log }).catch(log);
  const watchFile = deps.watchFile || fs.watchFile, unwatchFile = deps.unwatchFile || fs.unwatchFile;
  const setIntervalFn = deps.setInterval || setInterval, clearIntervalFn = deps.clearInterval || clearInterval;
  const setTimeoutFn = deps.setTimeout || setTimeout, clearTimeoutFn = deps.clearTimeout || clearTimeout;
  const fetchFn = deps.fetch || ((...a) => globalThis.fetch(...a));
  const defaultClientId = deps.clientId || CHIRP_CLIENT_ID;   // chirp's own app (a test's stand-in for it)
  const secrets = deps.secrets || context.secrets;
  const now = deps.now || Date.now;
  const configDir = deps.configDir || path.join(os.homedir(), '.config', 'agentic-works');   // shared with Agentic Works' other parts
  const cfg = (k) => vscode.workspace.getConfiguration('teams').get(k);
  const setNeeds = (key, value) => vscode.workspace.getConfiguration('teams').update('needsYou.' + key, value, vscode.ConfigurationTarget.Global);
  // Count Mentions Only counts them, as its name says it will: the @mentions' switch goes on with it (note 613)
  const countMentionsOnly = async () => {
    if (cfg('needsYou.groupMentions') === false) await setNeeds('groupMentions', true);
    await setNeeds('mentionsOnly', true);
  };
  const mentions = createMentionState(context.globalState);
  // What the secret rules find is hidden in the copies agents read and in what the sidebar keeps (note 721). The service
  // is the Agents part's; a context without services (a test of its own) hides with the short placeholder.
  const secretUse = context.services ? context.services.use('secretValues') : undefined;
  if (secretUse) context.subscriptions.push(secretUse);
  const holder = holderFor(secretUse);
  const hideShort = (t) => hideText(t, { exceptions: holder.hiding().exceptions });
  const cacheDir = deps.cacheDir || path.join(os.homedir(), '.cache', 'agentic-works');   // shared with Agentic Works' other parts
  const copiesDir = path.join(cacheDir, 'copies', 'teams'), currentFile = path.join(cacheDir, 'current.teams');
  const chatNames = createChatNames({ file: path.join(cacheDir, 'chat-names.teams'), list: (pages) => api.listChats(g, pages), hide: hideShort, enabled: () => cfg('agentFiles') !== false, now: () => now(), log: (m) => log(m) });
  const isFocused = () => vscode.window.state.focused;
  // for what counts as read: Agentic Works says too whether that is sure (note 150)
  const isThere = () => vscode.window.state.sure ?? isFocused();

  // channels: 'enabled' | 'off' | 'failed' | 'forbidden'; signIn: null | { stage, userCode?, verificationUri? }
  // chatPages: the pages of 50 the list reads (More chats… adds one; a reload starts again at one), moreChats: Graph has
  // more after them; unwritten: a chat whose last message is a system event, by id, as its read found it: { last, empty }
  // counts: an unread chat's number, by id, as its read found it: { n, to }, `to` the time of the newest message in it
  const s = { me: null, teams: [], chats: [], lastPreview: new Map(), counts: new Map(), status: null, throttle: null,
    signedOut: false, signIn: null, channels: 'off', chatPages: 1, moreChats: false, unwritten: new Map() };
  // The sign-in other parts use (note 320), offered below once `auth` exists; its hooks look at auth when asked.
  // `changed` tells them when a login starts or stops working, and when the account's data must be forgotten.
  const { service: signInService, changed: signInChanged, wantsMail } = createSignInService({
    signedIn: () => !s.signedOut && !!auth.account(), account: () => auth.account(), method: () => auth.method,
    company: () => app.company, signIn: () => signIn(), mail: () => mailNow(), allowMail: () => allowMail(),
    accessToken: () => readToken(() => auth.accessToken()), refresh: () => readToken(() => auth.refresh()),
  });
  // what the mail permission is for the parts using the sign-in; told when it changes (the token file and a company's
  // own app carry what they carry, and Teams asks nothing for them)
  const mailNow = () => (methodNow() === 'tokenFile' || app.company ? 'unknown' : auth.hasMail() ? 'allowed' : 'notAsked');
  let mailKey = 'unknown';
  const mailChanged = () => { const m = mailNow(); if (m !== mailKey) { mailKey = m; if (signedInKey === true) signInChanged('mail'); } };
  // every token read, Teams' own and the parts', may find what another window's step wrote (mail allowed there): the
  // parts hear of it then (R38); the calendar state likewise (note 313)
  let lastToken = null;   // the token last read: a company app's calendar access is read from its scopes
  const readToken = async (read) => { const t = await read(); lastToken = t; mailChanged(); calendarChanged(); return t; };
  // mail goes into a request only when it was granted before and a part wants it now (note 320)
  const mailAsked = () => methodNow() !== 'tokenFile' && !app.company && !!context.globalState.get(MAIL_WANTED) && wantsMail();
  // The calendar permission (note 313), mail's rules with teams.calendar.show for "a part wants it". A company's app and
  // the token file carry what their token's scopes say (a token that lists none counts as having it until a 403).
  const calendarShown = () => cfg('calendar.show') !== false;
  const calendarAsked = () => methodNow() !== 'tokenFile' && !app.company && !!context.globalState.get(CALENDAR_WANTED) && calendarShown();
  /** @returns 'off' | 'allowed' | 'notAsked' | 'noAccess' */
  const calendarNow = () => {
    if (!calendarShown()) return 'off';
    if (methodNow() === 'tokenFile') return auth.hasCalendar() ? 'allowed' : 'noAccess';
    if (app.company) return calendarIn((claims(lastToken) || {}).scopes) !== false ? 'allowed' : 'noAccess';
    return auth.hasCalendar() ? 'allowed' : 'notAsked';
  };
  // People's status (note 331): the presence permission, as the calendar's; a token that doesn't list it hasn't got it
  const statusShown = () => cfg('status.show') !== false;
  const presenceAsked = () => methodNow() !== 'tokenFile' && !app.company && !!context.globalState.get(PRESENCE_WANTED) && statusShown();
  const presenceNow = () => (app.company ? presenceIn((claims(lastToken) || {}).scopes) : auth.hasPresence());
  // the sidebar's Today follows it (calendarMoved, below)
  let calendarKey;
  const calendarChanged = () => { const c = calendarNow(); if (c !== calendarKey) { calendarKey = c; calendarMoved(c); } };
  // while a sign-in runs (its token reads, then signedIn()), a calendar change leaves the Calendar tab to signedIn(),
  // which reads it once at the end, signed in
  let signingIn = 0;
  // chirp.signedIn: true while a login works, for Agentic Works' walkthrough step; sent only when it changes
  let signedInKey;
  const setSignedIn = (v) => {
    if (signedInKey === v) return;
    signedInKey = v;
    signInChanged(v ? 'signedIn' : 'signedOut');
    Promise.resolve(vscode.commands.executeCommand('setContext', 'chirp.signedIn', v)).catch(() => { /* an older VS Code */ });
  };
  // chirp.signInCodeWaiting: true while a device code waits to be entered (Agentic Works' Get started shows it in place, and
  // reads it with chirp.signInCode); every change of s.signIn goes through setSignIn, so the key follows it
  let codeWaitingKey;
  const setSignIn = (v) => {
    s.signIn = v;
    signalConnection();
    const waiting = !!(v && v.stage === 'code');
    if (codeWaitingKey === waiting) return;
    codeWaitingKey = waiting;
    Promise.resolve(vscode.commands.executeCommand('setContext', 'chirp.signInCodeWaiting', waiting)).catch(() => { /* an older VS Code */ });
  };
  // The connection's answer for Agentic Works' Connections page (note 110): when its state began, and when Microsoft last
  // answered, good or bad. chirp.connection is a number raised whenever the answer's JSON differs from the last raised.
  const conn = { state: 'unchecked', since: Date.now(), asOf: null, raisedFor: '', number: 0, queued: false };
  function connectionRow() {
    const st = s.status;
    let state = 'connected', reason;
    if (s.signedOut && s.signIn && (s.signIn.stage === 'waiting' || s.signIn.stage === 'code')) state = 'waiting';   // signed in, a step running (channels) is still connected
    else if (s.signedOut) { state = 'signedOut'; reason = st && (st.kind === 'signin' || st.kind === 'error') ? st.text : 'Signed out'; }
    else if (s.throttle) { state = 'throttled'; reason = 'Teams is throttling, retrying'; }
    else if (st && st.kind === 'offline') { state = 'offline'; reason = OFFLINE; }
    else if (conn.asOf === null) state = 'unchecked';
    if (state !== conn.state) { conn.state = state; conn.since = Date.now(); }
    const row = { id: 'teams', state };
    if (state === 'connected') { const a = accountRow(); if (a && a.username) row.who = a.username; } else if (state !== 'unchecked') row.stopped = STOPPED;
    if (reason) row.reason = reason;
    row.since = conn.since;
    if (conn.asOf !== null) row.asOf = conn.asOf;
    return row;
  }
  // asked after every change of what the row is made of; one raise for the changes of one tick
  function signalConnection() {
    if (conn.queued) return;
    conn.queued = true;
    Promise.resolve().then(() => {
      conn.queued = false;
      const json = JSON.stringify(connectionRow());
      if (json === conn.raisedFor) return;
      conn.raisedFor = json;
      return vscode.commands.executeCommand('setContext', 'chirp.connection', ++conn.number);
    }).catch(() => { /* an older VS Code */ });
  }
  function markAnswer() { conn.asOf = Date.now(); signalConnection(); }
  // people's photos (design 330): cached under the extension's global storage; Graph is read when a photo is wanted, so g is late
  const photosDir = deps.photosDir || (context.globalStorageUri && context.globalStorageUri.fsPath ? path.join(context.globalStorageUri.fsPath, 'photos') : null);
  const faces = photosDir ? createFaces({ dir: photosDir, bytes: (p, o) => g.bytes(p, o) }) : null;
  const sidebar = new Sidebar(context.extensionUri, { meName: () => (s.me && s.me.displayName) || '', faces, photosDir, services: context.services });
  const offFaces = faces ? faces.onChanged(() => sidebar.facesChanged()) : null;
  const pollers = [];

  // ---- sign-in: the method from the settings, rebuilt when they change
  let tokenFile = '', auth = null, cancelSignIn = null, userCancelled = false;
  // inPlace: this sign-in was started with { inPlace: true } (Agentic Works' Get started, which shows the code itself): its
  // code opens neither the Teams view nor a notification
  let inPlace = false;
  // app: { clientId, tenant, company } — chirp's own app, or the company's from teams.signIn.clientId / .tenant
  let app = signInApp({}, defaultClientId), builtKey = null, configNote = null, writingApp = false;
  const signInKey = () => JSON.stringify(SIGN_IN_KEYS.map((k) => cfg('signIn.' + k) || ''));
  function buildAuth() {
    builtKey = signInKey();
    tokenFile = expandHome(cfg('signIn.tokenFile') || '');
    app = signInApp({ clientId: cfg('signIn.clientId'), tenant: cfg('signIn.tenant') }, defaultClientId);
    // an invalid value is ignored, and said once per change, as a note above the lists
    if (configNote && s.status && s.status.text === configNote) s.status = null;
    configNote = app.notes.length ? app.notes.join(' ') : null;
    if (configNote) { log(configNote); s.status = { kind: 'note', text: configNote }; }
    // the form's prefill (the settings as written), and the company app in use, for the signed-out page
    sidebar.update({ appSettings: { clientId: cfg('signIn.clientId') || '', tenant: cfg('signIn.tenant') || '' }, companyApp: app.company ? app.clientId : null });
    showStatus();
    const { clientId, tenant } = app;
    auth = createAuth({
      method: cfg('signIn.method') || 'auto', tokenFile, preferCode: app.company,
      makeEditor: () => (vscode.authentication && vscode.authentication.getSession ? createEditorAuth({ authentication: vscode.authentication, clientId, tenant, state: context.globalState, granted: app.company, wantsMail, wantsCalendar: calendarShown, wantsPresence: statusShown }) : null),
      makeDeviceCode: () => createDeviceCodeAuth(Object.assign({ secrets, fetch: fetchFn, clientId, tenant, granted: app.company, onCode: showCode }, deps.sleep ? { sleep: deps.sleep } : {})),
      makeTokenFile: () => createTokenFileAuth({ file: tokenFile, fetch: fetchFn }),
      onNote: (text) => setStatus({ kind: 'note', text }),
    });
  }
  buildAuth();
  const g = createGraph({ tokens: { accessToken: () => readToken(() => auth.accessToken()), refresh: () => readToken(() => auth.refresh()), tenantId: () => auth.tenantId() }, fetch: fetchFn, now });
  const methodNow = () => (auth.current() ? auth.current().method : null);
  const channelsOn = () => s.channels === 'enabled';
  const userOut = () => !!context.globalState.get(USER_SIGNED_OUT);
  // Needs you (note 620): the chats waiting on Sean, kept in a folder of records every window shares. The Teams icon's
  // badge is a hidden, always empty view's, so it shows from the window's start, before the sidebar's webview is ever
  // opened; VS Code adds up the badges of a container's views, so the sidebar's own view carries none.
  const badgeView = vscode.window.createTreeView('chirp.badge', { treeDataProvider: { getChildren: () => [], getTreeItem: (e) => e } });
  context.subscriptions.push(badgeView);
  // its badge adds the shares of Needs you, the meeting reminders (note 313) and time off (note 314), their tooltips one
  // under the other
  let needsBadge = { value: 0, tooltip: '' }, remindBadge = { value: 0, tooltip: '' }, timeOffBadge = { value: 0, tooltip: '' };
  const showBadge = () => {
    badgeView.badge = { value: needsBadge.value + remindBadge.value + timeOffBadge.value, tooltip: [needsBadge.tooltip, remindBadge.tooltip, timeOffBadge.tooltip].filter(Boolean).join('\n') };
  };
  let reminders = null;   // the signed-in account's: { id, dir, store, host } (startReminders, below the Today section)
  const needsStore = createNeedsStore({ dir: path.join(configDir, 'teams', 'needs'), watch: deps.watch });
  // the records written before their texts were hidden are rewritten, once, before any row is drawn from them
  clearOnce(path.join(configDir, 'teams', 'needs'), () => {
    try {
      needsStore.rewriteAll((r) => hideRecord(r, hideShort));
    } catch (e) { log(e); throw e; }
  });
  // Needs you's TL;DRs (note 630) are made and shown only while the Agents part is on, and its switch is too
  const tldrOn = () => vscode.workspace.getConfiguration('agenticWorks').get('agents.enabled', true) !== false
    && vscode.workspace.getConfiguration('agents').get('needsYouTldr.enabled', true) !== false;
  // The filter (note 610): a row the TL;DR's run is sure asks nothing of him is out of Needs you only while the TL;DR is
  // on and the filter's own switch is too. Off, no run is asked for a verdict, and every row is in Needs you
  const foldOn = () => tldrOn()
    && vscode.workspace.getConfiguration('agents').get('needsYouFilter.enabled', true) !== false;
  // Needs you's counts (note 610), by day: the rows its rules let in, what the model let go, and what it left unjudged.
  // Beside the records' folder, not in it: a Sign Out empties that, and leaves these, which hold no text
  const counts = createCounts({ dir: path.join(configDir, 'teams', 'counts'), now });
  // dispose() has run (the window closing, or Teams switched off): a TL;DR run still out keeps nothing and says nothing
  // (the output closes with the part), and a render after it, that run's or a poll's still out, writes neither the list
  // nor a copy (note 630)
  let disposed = false;
  const mentionsOnly = () => cfg('needsYou.mentionsOnly') !== false;
  // the rules of Needs you that he switched off (note 613), and their names as they are said
  const rulesOff = () => offRules(cfg);
  const rulesOffNamed = () => offNames(rulesOff(), { channelsOn: channelsOn() });
  const needs = createNeedsCheck({
    store: needsStore, now, log, channelsOn, hideSecrets: hideShort, tldrOn, foldOn, counts, mentionsOnly, off: rulesOff,
    // "Team › Channel" from the teams list: getChannel's lookup, as getChannel is made further down
    channelName: (teamId, id) => {
      const t = s.teams.find((x) => x.id === teamId); const c = t && t.channels.find((x) => x.id === id);
      return c ? `${t.name} › ${c.name}` : null;
    },
    lineShown: (key) => {
      const c = s.chats.find((x) => chatKey(x.id) === key);
      return c && c.lastMessagePreview ? c.lastMessagePreview.createdDateTime : null;
    },
    onView: (v) => {
      needsBadge = v.badge; showBadge();
      // the conversations' own lines follow their records (note 620, "One alert"): a chat another window knows to be read
      // further than this one's list says, and an @ that is over. A chat opened here is read up to now in the list, and in
      // its record only as far as its tab shows: an event after that would light the line again
      for (const { key, read } of v.moved) {
        const c = s.chats.find((x) => chatKey(x.id) === key);
        if (c) c.viewpoint = Object.assign({}, c.viewpoint, { lastMessageReadDateTime: later(model.readTime(c), read) });
      }
      mentions.settle((key, flag) => mentionOver(needs.record(key), flag));
      // noGroups: no rule lets a group chat in, so the heading has nothing to say of them
      sidebar.update({ needs: { rows: v.rows, count: v.count, mentionsOnly: v.mentionsOnly, checked: v.checked,
        off: offSaid(rulesOffNamed()), noGroups: v.mentionsOnly && rulesOff().has('groupMention') }, chats: chatRows(), teams: teamRows() });
      tldrFiles(v);
    },
  });
  // Needs you, ahead (note 630): after each poll, one window (the claims in files decide which) makes the TL;DR of each
  // row that has none for its newest message, newest first, one at a time (tldrReady and runTldr are below the polls)
  const tldrLog = (e) => { if (!disposed) log(e); };   // the output closes with Teams: a run still out says nothing
  const tldrPass = createAheadPass({
    // a claim only while signed in, and no Sign Out begun: one begun after the ready check's last look would find the
    // claims folder made again after its wipe
    claims: createClaims({ dir: path.join(configDir, 'teams', 'needs', 'claims'), now, may: () => !userOut() && !s.signedOut }),
    wanted: () => needs.tldrWanted(), ready: tldrReady, run: runTldr, log: tldrLog,
  });
  sidebar.onClear(({ key, at }) => { if (needs.clear(key, at)) markReadSoon(key, at); });
  // the number on a chat's line (note 620, "A visit clears the number"): he has read the chat, as far as the number counts
  sidebar.onMarkRead(({ id, at }) => markReadSoon(chatKey(id), at, true));
  // A chat he clears is marked read in Teams too (note 620, "One alert"), if Teams still has it unread: kept here, by id,
  // with the times of the row's message (`at`) and of the last its line showed at the click (`shown`), and the tries left, until the end of the
  // poll asked for now (markCleared). Its line counts as read from the click on (readOf), and the number it had is of
  // what he cleared. One he marks `read` by its number clears nothing: both times are of the newest message that counts
  const toMark = new Map(), marking = new Set();   // marking: those being marked now
  function markReadSoon(key, at, read = false) {
    const c = s.chats.find((x) => chatKey(x.id) === key);
    if (!c || !model.isUnread(c, s.me && s.me.id)) return;
    s.counts.delete(c.id);
    leaveToMark(c.id, { at, shown: read ? at : c.lastMessagePreview.createdDateTime, read });
    sidebar.update({ chats: chatRows() });
    chatPoller.soon();
  }
  function leaveToMark(id, want) {
    const had = toMark.get(id) || {}, c = s.chats.find((x) => x.id === id);
    toMark.delete(id);   // one cleared again goes last, also while its first mark is out
    // one that waits already and goes further stays, and the time that Teams asked for holds for either
    toMark.set(id, Object.assign({}, Date.parse(had.at) > Date.parse(want.at) ? had : want, { left: MARK_TRIES, from: want.from || had.from }));
    if (!c || model.isUnread(c, s.me && s.me.id, readOf(c))) return;   // somebody has written since: the line stays as it is
    s.counts.delete(id);
    if (want.read) mentions.clear(chatKey(id));
  }
  // A visit whose mark Teams refused counts as a click on the number (note 620, "A visit clears the number"), as far as the
  // chat's tab had it, which may be further than the list has. The mark goes at the end of a later poll of the list, and
  // not before the time that Teams asked for (`from`): till then a visit only takes it as far as he sees
  function leaveVisit(id, upTo, from) {
    leaveToMark(id, { at: upTo, shown: upTo, read: true, from });
    sidebar.update({ chats: chatRows() });
    return true;
  }
  const visitRefused = (id, upTo, e) => leaveVisit(id, upTo, now() + (e.retryAfterMs || 0));
  const markWaits = (id, upTo) => (toMark.get(id) || {}).from > now() && leaveVisit(id, upTo);
  // More chats…: one more page of 50, read by the next poll, now if none is running
  sidebar.onMore(() => { if (!s.moreChats || s.signedOut) return; s.chatPages++; chatPoller.kick(); });
  // every Sign Out, settings change or account change starts a new generation; poll results from an older one are dropped
  let gen = 0;
  function accountRow() { const a = auth.account(); return a ? { username: a.username || a.name || '', method: methodNow() } : null; }
  // The code shows in the Teams view, which is opened, and in a notification whose button copies it and opens the
  // page; signing in again while it waits shows them again (Sean's first-time run, 2026-11-24: a code in a plain
  // notification was gone before it could be used, and a second click did nothing).
  const COPY_AND_OPEN = 'Copy Code and Open Sign-in Page';
  function showCode({ userCode, verificationUri }) {
    setSignIn({ stage: 'code', userCode, verificationUri });
    sidebar.update({ signIn: s.signIn });
    if (!inPlace) revealCode();
  }
  function revealCode() {
    const c = s.signIn;
    if (!c || c.stage !== 'code') return;
    Promise.resolve(vscode.commands.executeCommand('workbench.view.extension.chirp')).catch(() => { /* no Teams view */ });
    Promise.resolve(vscode.window.showInformationMessage(`Teams: enter the code ${c.userCode} at ${c.verificationUri}`, COPY_AND_OPEN))
      .then((pick) => { if (pick === COPY_AND_OPEN) return vscode.commands.executeCommand('chirp.copyCode'); })
      .catch(log);
  }

  function showStatus() { sidebar.update({ status: s.status || s.throttle }); signalConnection(); }
  function setStatus(st) { s.status = st; showStatus(); }

  // fetched once per sign-in: a profile from the cache only draws the rows until then, in case the login changed
  let meFetched = false;
  // signed in, Needs you shows the account once it is known: a start offline learns it here, not in authenticated()
  async function ensureMe() { if (!meFetched) { s.me = await api.me(g); meFetched = true; if (faces) faces.setMe(s.me && s.me.id); if (!s.signedOut && s.me) { needs.show(s.me.id); if (!signingIn) startReminders(); } } return s.me; }   // in a sign-in, signedIn() starts them, after authenticated() has dropped another account's

  /** How far a chat to be marked read was cleared: by its record, or for one marked read by its number, what that counted. */
  const doneIn = (id, want) => (want.read ? { cleared: want.shown } : needs.record(chatKey(id)));
  /** The read time a chat's line goes by: Teams' own, or as far as he cleared its row (note 620, "One alert"). One still
   *  to be marked read in Teams is read already, also an event or an app's message after what the row had. */
  function readOf(c) {
    const want = toMark.get(c.id), last = c.lastMessagePreview;
    return want && last && clearedAll([last], doneIn(c.id, want), want.shown) ? last.createdDateTime : readTo(needs.record(chatKey(c.id)), model.readTime(c));
  }
  /** Whether a conversation's line has its @: flagged for a mention not answered, read or cleared since. */
  const calledIn = (key) => mentions.flagsOf(key).some((flag) => !mentionOver(needs.record(key), flag));
  function chatRows() {
    const meId = s.me ? s.me.id : null;
    return s.chats.filter((c) => !isUnwritten(c)).map((c) => {
      const { n, to } = s.counts.get(c.id) || {};
      return model.chatRow(c, meId, { mention: calledIn(chatKey(c.id)), unreadCount: n, counted: to, hide: hideShort, read: readOf(c) });
    });
  }
  /**
   * Nobody wrote in it, as its read found for the last message it still has (note 310, "Chats nobody wrote in"): a 1:1
   * made from Start a chat and never written in, which Teams doesn't list. Not read yet, it shows.
   */
  function isUnwritten(c) {
    const u = s.unwritten.get(c.id), last = c.lastMessagePreview;
    return !!(u && u.empty && last && u.last === last.id);
  }
  /** A chat whose last message is a system event, not read since that message came: its read decides whether it shows. */
  const toJudgeWritten = (c) => model.lastIsEvent(c) && (s.unwritten.get(c.id) || {}).last !== c.lastMessagePreview.id;

  /**
   * The chat as the cache keeps it: what the rows, names and read state need, nothing more. The last message is kept
   * as its row reads it, hidden over its text (a value in a code span too), and written back as HTML.
   */
  const slim = (c) => ({ id: c.id, topic: c.topic && hideShort(c.topic), chatType: c.chatType, viewpoint: c.viewpoint,
    members: (c.members || []).map((m) => ({ userId: m.userId, displayName: m.displayName })),
    lastMessagePreview: c.lastMessagePreview && { id: c.lastMessagePreview.id, createdDateTime: c.lastMessagePreview.createdDateTime, from: c.lastMessagePreview.from, messageType: c.lastMessagePreview.messageType,
      body: c.lastMessagePreview.body && Object.assign({}, c.lastMessagePreview.body, { contentType: 'html', content: textToHtml(hideShort(htmlToText(String(c.lastMessagePreview.body.content || '')))) }) } });
  // the chats nobody wrote in go with the list, so a start draws Chats without them
  function saveLists() { context.globalState.update(LISTS_KEY, { hidden: 1, me: s.me, chats: s.chats.map(slim), teams: s.teams, unwritten: [...s.unwritten].filter(([id]) => s.chats.some((c) => c.id === id)) }); }

  /** An unread chat whose last message changed, and its newest messages, `more` if it has others: does it mention Sean, and how many are unread? */
  function checkChat(c, me, messages, more) {
    const last = c.lastMessagePreview;
    // as far as he has cleared, not readOf: under an app's post he cleared too there may be a mention nobody knew of
    const read = readTo(needs.record(chatKey(c.id)), model.readTime(c));
    const fresh = messages.filter((m) => !read || Date.parse(m.createdDateTime) > Date.parse(read));
    for (const m of fresh) if (model.mentionsUser(m, me.id)) mentions.flag(chatKey(c.id), m.id, m.createdDateTime);
    s.counts.set(c.id, { n: model.unreadCount(messages, read, me.id, more), to: messages.map((m) => m.createdDateTime).reduce(later, null) });
    s.lastPreview.set(c.id, last && last.id);
  }

  /** He has read a chat, up to the message at `iso`, and Teams has it marked so: its line goes quiet, and its row leaves
   *  Needs you unless it asks him something. */
  function chatRead(chatId, iso) {
    const c = s.chats.find((x) => x.id === chatId), clock = new Date(now()).toISOString();
    if (!(Date.parse((toMark.get(chatId) || {}).at) > Date.parse(iso))) toMark.delete(chatId);   // one that waits, unless it goes further
    if (c) c.viewpoint = Object.assign({}, c.viewpoint, { lastMessageReadDateTime: clock });
    s.counts.delete(chatId); mentions.clear(chatKey(chatId));
    sidebar.update({ chats: chatRows() });
    // Teams' time of that message, else this machine's clock: a record only moves forward, so a clock running ahead
    // would hide, in every window, a group chat's new messages that arrive within the skew
    needs.read(chatId, iso || clock);
  }

  /**
   * The chats he cleared, or marked read by their number or a visit, marked read in Teams, one after another, at a poll's
   * end; also those he clears meanwhile. Teams marks all it has by then, so each chat's newest messages are read right
   * before: it is marked when they go back to the row he cleared, or to the newest message that the number counted or the
   * visit saw, nobody has written since (clearedAll), and none under a row he cleared mentions him unseen (missed), else
   * its row and its line are what that read found. Teams too busy, out of reach, or the sign-in lost: returned, for the
   * poll to end with, and the chat goes last, while it has tries left. Any other failure is logged, and the chat left as
   * Teams has it.
   */
  async function markCleared(me, g0, alive) {
    for (const [id, want] of toMark) {
      if (marking.has(id) || want.from > now()) continue;   // a poll beside this one (Refresh) is at it, or it is to wait
      const c = s.chats.find((x) => x.id === id), unread = !!c && model.isUnread(c, me.id), last = c && c.lastMessagePreview;
      // the list hasn't got what he saw in the chat's tab: it has three polls for that
      if (!unread && !(last && Date.parse(last.createdDateTime) >= Date.parse(want.shown)) && --want.left) continue;
      let messages = null, more = null, marked = false, failed = null;
      if (unread) {
        marking.add(id);
        try {
          ({ messages, next: more } = await api.chatMessages(g, id));
          const done = doneIn(id, want);
          if (g0 === gen && !needs.missed(chatKey(id), want.at, messages, me.id, alive) && clearedAll([c.lastMessagePreview, ...messages], done, want.shown, me.id)
            && messages.some((m) => Date.parse(m.createdDateTime) <= Date.parse(want.at))) {
            await api.markChatRead(g, id, me.id, auth.tenantId());
            marked = true;
          }
        } catch (e) { failed = e; }
        marking.delete(id);
        if (g0 !== gen) return null;
      }
      const since = toMark.get(id);   // another if he has cleared it again meanwhile, none if a visit has marked it
      if (since === want) toMark.delete(id);
      if (stopsReads(failed)) {
        if (since) since.from = now() + (failed.retryAfterMs || 0);
        if (since === want && --want.left) toMark.set(id, want);
        else s.lastPreview.delete(id);   // unread still, as Teams has it: the next poll counts it again
        return failed;
      }
      if (failed) log(failed);
      if (marked) { conversations.wasMarked(id, want.shown); if (want.read) chatRead(id, want.shown); else needs.marked(chatKey(id), want.shown); }
      else if (messages) {
        checkChat(c, me, messages, more);
        needs.judge(c, messages, me.id, alive);
      } else s.lastPreview.delete(id);   // not even read: as above
    }
    return null;
  }

  async function pollChats() {
    const g0 = gen;
    const me = await ensureMe();
    const { chats, more } = await api.listChats(g, s.chatPages);
    if (g0 !== gen) return;
    s.moreChats = more;
    const todo = [];
    for (const c of chats) {
      const last = c.lastMessagePreview;
      if (!model.isUnread(c, me.id, readOf(c))) { mentions.clear(chatKey(c.id)); s.counts.delete(c.id); s.lastPreview.set(c.id, last && last.id); continue; }
      if (s.lastPreview.get(c.id) !== (last && last.id)) todo.push(c);
    }
    // the list shows at once; the reads follow, a few at a time, and update the rows when done
    s.chats = chats;
    if (s.status && s.status.kind !== 'note') s.status = null;
    sidebar.update({ chats: chatRows(), moreChats: s.moreChats, status: s.status || s.throttle, chatsLoaded: true });
    askAboutNew();
    saveLists();
    chatNames.merge(chats, me.id);
    const events = chats.filter(toJudgeWritten);
    // Needs you writes only while this poll is the window's, and the folder still this account's: another window may
    // sign out, or in as someone else, meanwhile
    const alive = () => g0 === gen && needsStore.accountId() === me.id;
    const claimed = needs.claim(me.id);   // a folder that names no account (Sign Out in another window) is this window's again
    const judged = new Set(claimed ? needs.fromList(chats, me.id, alive).map((c) => c.id) : []);
    let stop = null;
    // one read serves both: the unread chats' mentions and counts in Chats, and Needs you's judging
    async function readChat(c) {
      let messages, more;
      try { ({ messages, next: more } = await api.chatMessages(g, c.id, { top: 20 })); } catch (e) {
        // throttled, Microsoft out of reach, or the sign-in lost (it fails every read alike): the reads not yet started
        // stop, and the poll fails once those in flight end, so a lost sign-in signs out then. Any other failure holds
        // back only this chat, logged unless it is a chat he can't read any more or one that is gone (403, 404)
        if (stopsReads(e)) stop = stop || e;
        else if (!(e && (e.status === 403 || e.status === 404))) log(e);
        return;
      }
      if (todo.includes(c)) checkChat(c, me, messages, more);
      if (events.includes(c)) s.unwritten.set(c.id, { last: c.lastMessagePreview.id, empty: model.unwritten(messages) });
      if (claimed && (todo.includes(c) || judged.has(c.id))) needs.judge(c, messages, me.id, alive);
      // a count never fails the chat's poll: what it throws (a message shape it doesn't expect) is logged
      if (claimed && alive()) { try { countNameCalls(c, messages, me); } catch (e) { log(e); } }
    }
    // note 610's count of what a looser rule would let in: his first name typed in a group or meeting chat, today, with
    // no @mention. Ids only are keys, so a message and a chat count once a day; whatever the setting and the filter
    function countNameCalls(c, messages, me) {
      if (c.chatType === 'oneOnOne') return;
      const day = new Date(now()); day.setHours(0, 0, 0, 0);
      const ids = nameCalls(messages, me.id, model.first(me.displayName), day.getTime());
      for (const id of ids) counts.add('teams.firstName.message', id);
      if (ids.length) counts.add('teams.firstName.chat', c.id);
    }
    // a few at a time, until one stops the reads (and the reads after it), or the poll is no longer the window's
    async function readAll(list) {
      let next = 0;
      await Promise.all(Array.from({ length: Math.min(CHECK_PARALLEL, list.length) }, async () => { while (next < list.length && !stop && g0 === gen) await readChat(list[next++]); }));
    }
    // Chats' reads first, and its rows update when they end; then the reads only Needs you needs, up to 50 on a fresh
    // folder, so Chats' counts and red @ never wait for them, nor for a 429 among them
    // (with them, the chats whose last message is an event: whether anybody wrote in them decides their rows)
    const first = todo.concat(events.filter((c) => !todo.includes(c)));
    await readAll(first);
    if (first.length && g0 === gen) { sidebar.update({ chats: chatRows() }); if (events.length) saveLists(); }
    await readAll(chats.filter((c) => judged.has(c.id) && !first.includes(c)));
    // "Checking…" ends with the window's first chat poll, also when the folder is another account's (none shows).
    // Either way what the poll wrote shows now, not when the folder's watcher hears it. Then the rows' TL;DRs
    // (note 630), after every poll that ends, something new or not: the pass never starts by itself, so a run waiting
    // out its two or ten minutes goes at the first poll after them
    if (!stop && g0 === gen) {
      needs.polled(); tldrAfterPoll();
      // last, so one chat whose mark keeps failing holds nothing else up
      if (toMark.size) { stop = await markCleared(me, g0, alive); needs.render(); }
    } else needs.render();
    if (stop) throw stop;
  }

  /** What a failed poll means for the sidebar. */
  function onPollError(e) {
    if (e instanceof SignInNeeded) return signedOut({ lost: !s.signedOut && methodNow() !== 'tokenFile' });
    if (e instanceof Offline) return setStatus({ kind: 'offline', text: OFFLINE });
    log(e);
  }
  function guarded(run) {
    // throttling and being offline go back to the poller, which backs off; the rest is shown or logged here
    return async () => {
      try { await run(); markAnswer(); } catch (e) {
        if (!(e instanceof Offline) && !(e instanceof GraphTimeout)) markAnswer();   // Microsoft answered, if badly
        if (e && (e.status === 429 || e.status === 503)) throw e;
        onPollError(e);
        if (e instanceof Offline) throw e;
      }
    };
  }

  function addPoller(run, everyMs) {
    const p = createPoller({ run: guarded(run), everyMs, isFocused, timers: deps.setTimeout ? { set: setTimeoutFn, clear: clearTimeoutFn } : undefined, onThrottle: (note) => { s.throttle = note ? { kind: 'throttle', text: note } : null; showStatus(); }, onError: log });
    pollers.push(p);
    p.remove = () => { p.stop(); const i = pollers.indexOf(p); if (i >= 0) pollers.splice(i, 1); };
    return p;
  }

  // While signed out: watch the token file (if that's the method), and try every 5 s, since another window or tool may sign
  // in meanwhile. Any good read, or a successful Sign In or Refresh, signs chirp back in.
  let recheck = null, onChange = null, watchedFile = '';
  function stopWatching() {
    if (onChange) { unwatchFile(watchedFile, onChange); onChange = null; }
    if (recheck !== null) { clearIntervalFn(recheck); recheck = null; }
  }
  function signedOut({ lost = false } = {}) {
    if (s.signedOut) return;
    s.signedOut = true;
    setSignedIn(false);
    sendCalendar();   // no Today section while signed out
    statusStep = null; sendStatusOffer(); status.clear();   // nor people's status, or the offer to show it
    stopReminders();   // the pending ones dropped; the account's folder (its silenced list) kept
    for (const p of pollers) p.stop();
    needs.hide();   // a lost sign-in keeps the records, for when it is back; Sign Out empties them (signOut)
    setSignIn({ stage: 'signedOut' });
    const method = cfg('signIn.method') || 'auto';
    if (method === 'tokenFile' && !tokenFile) setStatus({ kind: 'signin', text: NO_TOKEN_FILE });
    else if (tokenFile && method !== 'editor' && method !== 'deviceCode') setStatus({ kind: 'signin', text: `Sign in with the tool that keeps ${tokenFile}` });
    else if (lost) setStatus({ kind: 'signin', text: LOST });
    sidebar.update({ signIn: s.signIn, account: null });
    signalConnection();
    stopWatching();
    // signed out by the user: only Sign In brings chirp back. The list of what needs him goes: see below
    if (userOut()) { mirror.dropList(); chatNames.drop(); return; }
    watchForSignIn();
  }
  // Another window's Sign Out is first seen here: as a poll it refused (signedOut, above) or, this window's sign-in
  // lost already, at a try to sign in again (retry). The list of what needs him goes then, as the Sign Out's own
  // window takes it away; one of an older build doesn't (note 630)
  function watchForSignIn() {
    const retry = async () => {
      if (userOut()) { mirror.dropList(); chatNames.drop(); return; }
      if (!s.signedOut) return;
      try { await auth.accessToken(); await authenticated(); markAnswer(); } catch (e) { if (!(e instanceof Offline)) markAnswer(); /* still signed out */ }
    };
    if (tokenFile) { watchedFile = tokenFile; onChange = () => { retry(); }; watchFile(tokenFile, { interval: 5000 }, onChange); }
    recheck = setIntervalFn(retry, 5000);
  }
  // ---- the root's commands (Agentic Works): run only when listed, as Pull Requests does (parts/pull-requests/src/handoff.js)
  let rootCommands = null;
  const rootHas = async (id) => {
    if (rootCommands === null) {
      try { rootCommands = new Set(await vscode.commands.getCommands(true)); } catch { rootCommands = new Set(); }
    }
    return rootCommands.has(id);
  };
  const showConnectionsLink = async () => { rootCommands = null; sidebar.update({ connections: await rootHas('agenticWorks.connections') }); };
  /** A Sign Out made in the view, cleared, and the watch for a sign-in armed again (the file, and the 5 s retry): before a
   *  sign-in the user asked for that the token file's tool completes, from the view's Sign In or the root's Connections
   *  page (chirp.refresh { signIn: true }; note 110, calls 28 and 29). */
  async function clearSignOut() {
    await context.globalState.update(USER_SIGNED_OUT, undefined);
    if (s.signedOut) { stopWatching(); watchForSignIn(); }
  }
  /**
   * The view's Sign In. With a token file kept by another tool and the root there, the tool's own sign-in runs, through the
   * root (force: its row may read connected while Teams is signed out), and the file is watched for what it writes. Else
   * chirp.signIn reads the file as before. chirp.signIn itself never routes here: the root falls back to it.
   */
  async function viewSignIn() {
    const method = cfg('signIn.method') || 'auto';
    if (tokenFile && (method === 'auto' || method === 'tokenFile') && await rootHas('agenticWorks.teamsSignIn')) {
      await clearSignOut();
      return vscode.commands.executeCommand('agenticWorks.teamsSignIn', { force: true });
    }
    return vscode.commands.executeCommand('chirp.signIn');
  }
  /** A working login was found, by any path: confirm who it is, and clear the last account's data if it's someone else. */
  async function authenticated() {
    const prev = s.me && s.me.id;
    meFetched = false;
    let me;
    signingIn++; try { me = await ensureMe(); } finally { signingIn--; }   // its token read may find the calendar changed
    const another = !!prev && prev !== me.id;
    const wasIn = signedInKey === true;
    if (another) { signInChanged('forget'); clearData(); s.me = me; meFetched = true; if (faces) faces.setMe(me.id); }
    needs.signedIn(me.id);   // the folder is this account's: another account's records go
    signedIn();
    if (another && wasIn) signInChanged('signedIn');   // setSignedIn says nothing when it was already true: this is a new account
  }
  function signedIn() {
    s.signedOut = false;
    // a first sign-in says 'signedIn', which already tells the mail state; one made while signed in says nothing, so a
    // plain sign-in that dropped mail is heard as a mail change
    if (signedInKey === true) mailChanged(); else mailKey = mailNow();
    cal.forbidden = false;   // a sign-in reads the calendar again after a 403
    signingIn++; try { calendarChanged(); } finally { signingIn--; }   // the tab is read once, below, when signed in
    setSignedIn(true);
    sendCalendar();
    startReminders();   // the account known: its own state; a sign-in that stays on it keeps the host running
    calendarTab.refresh();   // a tab brought back while signed out reads now
    stopWatching();
    setSignIn(null);
    if (s.status && s.status.kind === 'signin') s.status = null;
    // a token file or a company app carries whatever it was granted: channels are tried, and a 403 turns them off
    const granted = methodNow() === 'tokenFile' || app.company;
    s.channels = granted ? (s.channels === 'forbidden' ? 'forbidden' : 'enabled') : (auth.hasChannels() ? 'enabled' : 'off');
    sidebar.update({ signIn: null, account: accountRow(), channels: s.channels, status: s.status || s.throttle });
    needs.render();   // channel rows count only while channels are on
    signalConnection();
    sendStatusOffer();
    if (!disposed) for (const p of pollers) p.start();   // not for a sign-in that ends after the window has
  }

  /** What chirp keeps about the account: cached lists, mention state, the copies under ~/.cache/agentic-works/copies/teams, and current.teams and needs-you.teams at the top of ~/.cache/agentic-works, open tabs. */
  function clearData() {
    gen++;
    context.globalState.update(LISTS_KEY, undefined);
    mentions.reset();
    if (faces) { faces.clear(); faces.setMe(null); }
    s.me = null; meFetched = false; s.chats = []; s.teams = []; s.counts.clear(); s.lastPreview.clear(); s.unwritten.clear(); toMark.clear(); s.chatPages = 1; s.moreChats = false;
    stopReminders();   // the next account gets a host and a folder of its own
    Object.assign(cal, { meetings: [], remind: null, day: null, error: null, forbidden: false }); noChat.clear();
    calendarTab.close();   // it holds this account's meetings: closed, so a reload doesn't bring it back
    mirror.clearAll(); chatNames.drop();
    conversations.dropAll();
    status.clear(); askedAbout = '';
    sidebar.update({ chats: [], teams: [], chatsLoaded: false, teamsLoaded: false });
  }

  async function signIn({ inPlace: here = false } = {}) {
    if (cancelSignIn) {   // already signing in: show where it waits (in place: the page that asked shows it already)
      if (here) return;
      if (s.signIn && s.signIn.stage === 'code') return revealCode();
      Promise.resolve(vscode.commands.executeCommand('workbench.view.extension.chirp')).catch(() => { /* no Teams view */ });
      return;
    }
    const listeners = [];
    const cancel = { isCancellationRequested: false, onCancellationRequested: (fn) => { listeners.push(fn); return { dispose() {} }; } };
    cancelSignIn = () => { userCancelled = true; cancel.isCancellationRequested = true; listeners.forEach((f) => f()); };
    userCancelled = false;
    inPlace = here;
    setSignIn({ stage: 'waiting' }); sidebar.update({ signIn: s.signIn });
    try {
      await auth.signIn({ channels: false, newAccount: userOut(), cancel });
    } catch (e) {
      cancelSignIn = null;
      // the signed-out page then says what "Need admin approval" means, in case that's where Microsoft stopped
      const hint = e instanceof SignInCancelled || (e instanceof SignInFailed && HINT_KINDS.has(e.kind));
      setSignIn(hint ? { stage: 'signedOut', hint: true } : { stage: 'signedOut' }); sidebar.update({ signIn: s.signIn });
      if (e instanceof SignInCancelled) return;
      if (e instanceof SignInNeeded) { s.signedOut = false; return signedOut(); }   // says what to do: the token file, or none set
      if (e instanceof SignInFailed) { setStatus({ kind: 'error', text: e.message }); log(e); return; }
      if (e instanceof Offline) { setStatus({ kind: 'offline', text: UNREACHABLE }); return; }
      setStatus({ kind: 'error', text: `chirp couldn't sign in: ${e && e.message}` }); log(e); return;
    }
    cancelSignIn = null;
    await context.globalState.update(USER_SIGNED_OUT, undefined);
    if (s.status && (s.status.kind === 'error' || s.status.kind === 'note' || s.status.kind === 'signin')) s.status = null;
    try { await authenticated(); } catch (e) { onPollError(e); return; }
    if (methodNow() !== 'tokenFile' && context.globalState.get(CHANNELS_WANTED) && !auth.hasChannels()) await enableChannels();
    // the channels request carried mail and calendar too when they were wanted, so a sign-in code user isn't given three
    // codes in a row; without it, mail and calendar are asked together in one step
    // (and people's status with them)
    if ((mailAsked() && !auth.hasMail()) || (calendarAsked() && !auth.hasCalendar()) || (presenceAsked() && !auth.hasPresence())) await enableExtras();
  }

  /**
   * Starts a step that asks for more permissions on top of the sign-in: not with the token file, not while signed out,
   * not while another step runs, never as a first sign-in (chats come first). Returns its cancel, or null.
   */
  function beginStep() {
    if (methodNow() === 'tokenFile' || cancelSignIn || s.signedOut || !auth.current()) return null;
    const listeners = [];
    const cancel = { isCancellationRequested: false, onCancellationRequested: (fn) => { listeners.push(fn); return { dispose() {} }; } };
    cancelSignIn = () => { userCancelled = true; cancel.isCancellationRequested = true; listeners.forEach((f) => f()); };
    userCancelled = false;
    inPlace = false;
    setSignIn({ stage: 'waiting' }); sidebar.update({ signIn: s.signIn });
    return cancel;
  }
  function endStep() {
    cancelSignIn = null;
    setSignIn(null);
  }

  /** A step that asked for people's status among the rest came to nothing: Microsoft refuses all of it for one permission,
   *  and doesn't say which, so status is asked no more until he allows it again, and the next try has the rest (note 331). */
  async function statusRefused(e, presence) {
    if (presence && !userCancelled && (e instanceof SignInFailed || e instanceof SignInCancelled)) await context.globalState.update(PRESENCE_WANTED, undefined);
  }

  async function enableChannels() {
    const cancel = beginStep();
    if (!cancel) return;
    const presence = presenceAsked();
    try {
      // one token per way of signing in: mail and calendar stay in it when they are wanted
      await auth.signIn({ channels: true, mail: mailAsked(), calendar: calendarAsked(), presence, cancel });
      s.channels = 'enabled';
      await context.globalState.update(CHANNELS_WANTED, true);
      teamsPoller.kick(); mentionPoller.kick();
    } catch (e) {
      // chirp can't tell "an admin must approve" from cancelling: any failure but chirp's own Cancel gets the admin link
      s.channels = userCancelled ? 'off' : 'failed';
      if (e instanceof SignInFailed && e.kind === 'storage') { s.channels = 'off'; setStatus({ kind: 'error', text: e.message }); }
      if (!(e instanceof SignInCancelled) && !(e instanceof SignInFailed)) log(e);
      await statusRefused(e, presence);
    } finally {
      endStep();
      sidebar.update({ signIn: null, channels: s.channels });
      sendStatusOffer(); statusPoller.soon();
      needs.render();
      mailChanged(); calendarChanged();
    }
  }

  /**
   * The mail step, as the channels step is: the same guards, waiting stage and Cancel, and a sign-in code shows as it
   * does there. It asks for chats, channels when they are on, and mail together. Teams shows nothing of its own when
   * it fails, and leaves its channels alone: Email says "Mail wasn't allowed."
   * @returns 'allowed' | 'cancelled' (Teams' own Cancel, or nothing was asked) | 'failed'
   */
  function enableMail() { return extraStep(() => ({ mail: true, calendar: calendarAsked(), presence: presenceAsked() }), MAIL_WANTED); }
  /** The calendar step (note 313), as the mail step, with mail kept when it is wanted. */
  function enableCalendar() { return extraStep(() => ({ mail: mailAsked(), calendar: true, presence: presenceAsked() }), CALENDAR_WANTED); }
  /** The step for people's status (note 331), likewise. */
  function enablePresence() { return extraStep(() => ({ mail: mailAsked(), calendar: calendarAsked(), presence: true }), PRESENCE_WANTED); }
  /** At a sign-in: mail, calendar and people's status, whichever is wanted, in one step. */
  function enableExtras() { return extraStep(() => ({ mail: mailAsked(), calendar: calendarAsked(), presence: presenceAsked() }), null); }
  /** One step asking chats, channels when they are on, and `ask()`'s mail, calendar and status; `wanted`: the key it sets. */
  async function extraStep(ask, wanted) {
    const cancel = beginStep();
    if (!cancel) return 'cancelled';
    let answer = 'allowed';
    const asked = ask();
    try {
      await auth.signIn(Object.assign({ channels: auth.hasChannels() }, asked, { cancel }));
      if (wanted) await context.globalState.update(wanted, true);
    } catch (e) {
      answer = userCancelled ? 'cancelled' : 'failed';
      if (!(e instanceof SignInCancelled) && !(e instanceof SignInFailed)) log(e);
      await statusRefused(e, asked.presence);
    } finally {
      endStep();
      sidebar.update({ signIn: null });
      sendStatusOffer(); statusPoller.soon();   // with what the step brought, not a minute on
      mailChanged(); calendarChanged();
    }
    return answer;
  }

  /** What Email asks of Teams: the token file and a company's own app need no step. Mail already allowed, here or in
   *  another window (this one sees that once it reads its token again, so it does first), needs none either, and the
   *  parts hear of it if they haven't (R38). */
  async function allowMail() {
    if (methodNow() === 'tokenFile' || app.company) return 'allowed';
    if (cancelSignIn || s.signedOut || !auth.current()) return 'cancelled';
    if (!auth.hasMail()) { try { await readToken(() => auth.accessToken()); } catch (_) { /* the step asks, as before */ } }
    if (auth.hasMail()) { mailChanged(); return 'allowed'; }
    return enableMail();
  }

  /** What the sidebar's Allow calendar asks (Task 3), as allowMail; with teams.calendar.show off it asks nothing. */
  async function allowCalendar() {
    if (!calendarShown()) return 'cancelled';
    if (methodNow() === 'tokenFile' || app.company) return 'allowed';
    if (cancelSignIn || s.signedOut || !auth.current()) return 'cancelled';
    if (!auth.hasCalendar()) { try { await readToken(() => auth.accessToken()); } catch (_) { /* the step asks */ } }
    if (auth.hasCalendar()) { calendarChanged(); return 'allowed'; }
    return enableCalendar();
  }

  async function signOut() {
    if (cancelSignIn) cancelSignIn();
    for (const p of pollers) p.stop();
    await context.globalState.update(USER_SIGNED_OUT, true);
    try { await auth.signOut(); } catch (e) { log(e); }
    await context.globalState.update(CHANNELS_WANTED, undefined);
    await context.globalState.update(MAIL_WANTED, undefined);
    await context.globalState.update(CALENDAR_WANTED, undefined);
    await context.globalState.update(PRESENCE_WANTED, undefined);
    await context.globalState.update(STATUS_NOT_NOW, undefined);
    lastToken = null;
    signInChanged('forget');   // Sign Out, never a lost login: others drop what they keep of this account
    clearData();
    needs.signedOut();
    s.channels = 'off';
    s.signedOut = false;   // so signedOut() below runs in full
    signedOut();
    sidebar.update({ channels: s.channels });
    needs.render();
  }

  const chatPoller = addPoller(pollChats, CHAT_LIST_MS);

  // ---- the names of all his chats, for agents (note 242): read again every few hours by one window or another, the
  // first time once a start's own reads are done. A failure shows nowhere but the log, and never says a thing about the
  // sign-in: the chat list's poll does both. A 429, or no network, backs off as any poll does
  const startedAt = now();
  async function walkChatNames() {
    if (now() - startedAt < CHAT_NAMES_MS || !s.me || !chatNames.due(s.me.id)) return;
    const g0 = gen;
    try { await chatNames.walk(s.me.id, () => g0 === gen && !s.signedOut && !disposed); } catch (e) { if (!(e instanceof SignInNeeded)) throw e; }
  }
  pollers.push(createPoller({ run: walkChatNames, everyMs: CHAT_NAMES_MS, isFocused, timers: deps.setTimeout ? { set: setTimeoutFn, clear: clearTimeoutFn } : undefined, onError: log }));

  // ---- people's status (note 331): the dot on the photo of the other person in a chat of two. Presence where the sign-in
  // has it, else the calendars' free/busy, else nothing. In the background, as the walk above: a failure shows nowhere but
  // the log, and says nothing about the sign-in
  const statusPeople = () => {
    const meId = s.me && s.me.id, mine = auth.tenantId();
    // someone of another company: neither way knows him
    return meId ? s.chats.map((c) => model.personOf(c, meId)).filter((p) => p && !(p.tenantId && mine && p.tenantId !== mine)) : [];
  };
  const statusWays = () => (statusShown() ? [presenceNow() && 'presence', calendarNow() === 'allowed' && 'calendar'].filter(Boolean) : []);
  const status = createStatus({ g, now, ways: statusWays, people: statusPeople, key: () => lastToken, log,
    changed: () => { sidebar.update({ statuses: status.all() }); conversations.statusChanged(); } });
  async function pollStatus() {
    if (!sidebar.visible() && !conversations.showsPerson()) return;   // nobody sees them
    try { await status.run(); } catch (e) { if (!(e instanceof SignInNeeded)) throw e; }
  }
  const statusPoller = createPoller({ run: pollStatus, everyMs: STATUS_MS, isFocused, timers: deps.setTimeout ? { set: setTimeoutFn, clear: clearTimeoutFn } : undefined, onError: log });
  pollers.push(statusPoller);
  // people the list didn't have before are asked about at once, not a minute on
  let askedAbout = '';
  function askAboutNew() {
    const who = statusPeople().map((p) => `${p.id} ${p.mail}`).sort().join();
    if (who !== askedAbout) { askedAbout = who; statusPoller.soon(); }
  }
  // Agentic Works' own app may ask for it: a line over Chats, until he answers. A company's app and the token file carry
  // what they carry, so nothing is offered. offer: 'asking' while the step runs, 'refused' after one that failed
  let statusStep = null;
  function sendStatusOffer() {
    const open = signedInNow() && ownApp() && statusShown() && !presenceNow() && !context.globalState.get(STATUS_NOT_NOW);
    sidebar.update({ statusOffer: open ? statusStep || 'ask' : null });
  }
  async function allowStatus() {
    if (statusStep === 'asking' || !ownApp() || !statusShown()) return;
    statusStep = 'asking'; sendStatusOffer();
    let answer = 'cancelled';
    try { answer = await enablePresence(); } finally { statusStep = answer === 'failed' ? 'refused' : null; sendStatusOffer(); }
  }
  async function hideStatusOffer() { statusStep = null; await context.globalState.update(STATUS_NOT_NOW, true); sendStatusOffer(); }
  /** The setting changed: off, the dots go at once; on again, the offer too is back. */
  async function statusSetting() {
    if (!statusShown()) status.clear();
    else { await context.globalState.update(STATUS_NOT_NOW, undefined); statusPoller.soon(); }
    sendStatusOffer();
  }

  // ---- Today (note 313): today's meetings for the sidebar, read while signed in with the calendar shown and allowed
  const COULDNT_REFRESH = "Couldn't refresh the calendar";
  const NO_ACCESS = { company: "Your company's app doesn't include calendar access.", tokenFile: "The token file's sign-in doesn't include calendar access." };
  // meetings: as read, with their links, which the clicks need and the page doesn't get. forbidden: a 403 said this
  // sign-in can't read the calendar, whatever its token claims, until Refresh, a sign-in or a change in the token.
  // asking, refused: the sidebar's Allow calendar is running, or failed
  // remind: the meetings the reminders compare with the clock (the same read, to 10 past midnight after 11:50 PM), null
  // until a read succeeds, so a loading or failed read never prunes the reminders' state
  const cal = { meetings: [], remind: null, day: null, error: null, forbidden: false, asking: false, refused: false };
  const noChat = new Set();   // meetings whose chat Graph refused or doesn't have: their click shows their card until a reload
  const ownApp = () => methodNow() !== 'tokenFile' && !app.company;
  const signedInNow = () => signedInKey === true && !s.signedOut;
  const localDay = (d) => [d.getFullYear(), d.getMonth() + 1, d.getDate()].map((n) => String(n).padStart(2, '0')).join('-');
  // The Calendar tab's New meeting (note 313): made here by a sign-in whose token may; another's is made in Outlook on the
  // web, so no one is asked for one more permission. createRefused: the token that said it may, and Graph refused.
  let createRefused = null;
  const newMeeting = createNewMeeting({ graph: { get: (p) => g.get(p), post: (p, b) => g.post(p, b), getAll: (p, n) => g.getAll(p, n) }, log, now, timers: { set: setTimeoutFn, clear: clearTimeoutFn },
    mode: () => (!signedInNow() || calendarAccess() !== 'allowed' ? null : canCreate((claims(lastToken) || {}).scopes) && createRefused !== lastToken ? 'here' : 'outlook'),
    prefix: () => String(cfg('calendar.rooms') || '').trim(), account: () => gen, me: () => s.me && s.me.id,
    openOutside: (url) => openOutside(url), warn: (text) => { vscode.window.showWarningMessage(text); },
    changed: () => { calendarTab.refresh(); calendarPoller.kick(); },
    refused: () => { createRefused = lastToken; calendarTab.redraw(); } });
  // The tab's days off and holidays (note 314), from the company's own program, which Agentic Works offers when the company
  // file names one
  const timeOffUse = context.services ? context.services.use('timeOff') : undefined;
  if (timeOffUse) context.subscriptions.push(timeOffUse, timeOffUse.onDidChange(() => { timeOff.send(); sendCalendar(); }));
  // what came of a request (note 314): one folder for every window, whoever is signed in to Teams, as the program's own
  // sign-in is. Without the notifications' companion the badge and Today's line say it
  const timeOffNews = createTimeOffNews({ dir: path.join(configDir, 'teams', 'timeOff'), watch: deps.watch, now, log,
    timers: { setInterval: setIntervalFn, clearInterval: clearIntervalFn },
    on: () => !!(timeOffUse && timeOffUse.value) && signedInNow() && calendarAccess() === 'allowed', name: () => timeOffUse.value.name,
    check: () => timeOff.check(), companion: { has: () => companion.has(), remind: (r) => companion.remind(r) },
    onBadge: (value, tooltip) => { timeOffBadge = { value, tooltip }; showBadge(); },
    changed: () => { timeOff.send(); sendCalendar(); } });
  const timeOff = createTimeOff({ program: () => timeOffUse && timeOffUse.value, state: context.globalState, graph: { get: (p) => g.get(p), post: (p, b) => g.post(p, b), del: (p) => g.del(p) }, news: timeOffNews, log, now, me: () => (s.me && s.me.id) || null,
    canBlock: () => newMeeting.mode() === 'here',
    ask: async (text, detail, yes) => (await vscode.window.showWarningMessage(text, { modal: true, detail }, yes)) === yes,
    offer: async (text, button) => (await vscode.window.showWarningMessage(text, button)) === button,
    info: async (text, ...button) => (await vscode.window.showInformationMessage(text, ...button)) === button[0] && button.length > 0, warn: (text) => { vscode.window.showWarningMessage(text); },
    openOutside: (url) => openOutside(url), openDay: (day) => openCalendar(day), changed: () => { calendarTab.refresh(); calendarPoller.kick(); } });
  /** The meetings he organizes that aren't over, with their rooms' answers: read only when there are any. */
  async function withRooms(meetings, range) {
    if (!meetings.some((m) => m.response === 'organizer' && m.place && m.end > now())) return meetings;
    let answers;
    try { answers = await readRoomAnswers(g, range); } catch (e) { log(e); return meetings; }
    return meetings.map((m) => (answers.has(m.id) ? Object.assign({}, m, { rooms: answers.get(m.id) }) : m));
  }
  // the Calendar tab (note 313): the week or month, read only while signed in with the calendar allowed. Without access
  // (not asked, refused, or after a 403) it reads and logs nothing: null, an empty grid, until a grant or Refresh
  const calendarTab = createCalendarTab({ vscode, context, now, log, signedIn: signedInNow, timers: { set: setTimeoutFn, clear: clearTimeoutFn }, handOverMs: deps.handOverMs,
    read: async (from, to) => {
      if (calendarAccess() !== 'allowed') return null;
      const g0 = gen;
      try { return await withRooms(await readMeetings(g, { from, to }), { from, to }); } catch (e) {
        if (!(e && e.status === 403) || g0 !== gen) throw e;
        // as Today's own 403: reading stops until Refresh, a sign-in or the token changes, and the sidebar says why
        Object.assign(cal, { forbidden: true, meetings: [], remind: null, error: null }); calendarPoller.stop(); sendCalendar(); remindTick();
        return null;
      }
    },
    openMeeting: (id) => openMeetingChat(id), joinMeeting: (id) => joinClicked(id), openOutlook: (id) => openOutlook(id), invitation: async (id) => ({ ...(await readInvitation(g, id)), rules: conversations.linkRules }), openJiraLink: (m) => conversations.openJiraLink(m), newMeeting, timeOff, bell: (id, does) => bellClicked(id, does), views: (list) => meetingViews(list) });
  /** 'allowed' | 'notAsked' | 'asking' | 'refused' | 'noAccess'. A 403 with Agentic Works' own app means the grant was
   *  taken back: Allow calendar again; with a company app or the token file, that way's no-access line. */
  function calendarAccess() {
    const c = calendarNow();
    if (c === 'noAccess' || (c === 'allowed' && cal.forbidden && !ownApp())) return 'noAccess';
    if (c === 'allowed' && !cal.forbidden) return 'allowed';
    return cal.asking ? 'asking' : cal.refused ? 'refused' : 'notAsked';
  }
  const dayShown = () => cal.day || localDay(new Date(now()));   // Today's day
  function sendCalendar() {
    const access = calendarAccess();
    sidebar.update({ calendar: {
      show: signedInNow() && calendarShown(), access,
      noAccess: access === 'noAccess' ? NO_ACCESS[methodNow() === 'tokenFile' ? 'tokenFile' : 'company'] : null,
      meetings: meetingViews(cal.meetings), error: cal.error, day: dayShown(), timeOff: timeOffNews.rows(),
    } });
    timeOffNews.tick();
  }
  async function pollCalendar() {
    if (!signedInNow() || calendarNow() !== 'allowed' || cal.forbidden) return;
    const g0 = gen, at = new Date(now());
    let all;
    try { all = await readMeetings(g, remindBounds(at)); } catch (e) {
      if (g0 !== gen) return;
      if (e && e.status === 403) { Object.assign(cal, { forbidden: true, meetings: [], remind: null, error: null }); calendarPoller.stop(); sendCalendar(); remindTick(); return; }
      // throttled, offline or the sign-in lost: the poller's backoff, or the sign-out, as for chats
      if (stopsReads(e) && !(e instanceof GraphTimeout)) throw e;
      log(e);
      cal.error = COULDNT_REFRESH; sendCalendar(); return;
    }
    if (g0 !== gen) return;
    // Today shows the day's; the reminders get the whole read (note 313), without his own days off (note 314)
    Object.assign(cal, { meetings: onDay(all, at), remind: all.filter((m) => !timeOff.isBlock(m.id)), day: localDay(at), error: null });
    sendCalendar();
    remindTick();
  }
  const calendarPoller = addPoller(pollCalendar, CALENDAR_MS);
  /** Reading again: after Refresh, a sign-in, a grant, or the setting turned on. */
  function resumeCalendar() {
    cal.forbidden = false;
    sendCalendar();
    if (!signingIn) calendarTab.refresh();   // the tab too (it reads nothing without access); a sign-in reads it itself
    if (signedInNow()) { calendarPoller.start(); calendarPoller.kick(); }
  }
  /** calendarNow() changed: the setting, a grant, the token's scopes. */
  function calendarMoved(c) {
    if (c === 'allowed') cal.refused = false;
    if (c === 'off') { calendarPoller.stop(); sendCalendar(); } else resumeCalendar();
    remindTick();
  }
  /** The sidebar's Allow calendar (and Try again). Access follows calendarNow() after it, not its answer: a company
   *  app or the token file answers 'allowed' and may still have none. */
  async function sidebarAllowCalendar() {
    if (cal.asking) return;
    cal.asking = true; cal.refused = false; sendCalendar();
    let answer = 'cancelled';
    // after a 403 with Agentic Works' own app the token may still list the grant taken back: the step asks again
    try { answer = cal.forbidden && ownApp() ? await enableCalendar() : await allowCalendar(); } finally { cal.asking = false; }
    cal.refused = answer === 'failed';
    if (answer === 'allowed') resumeCalendar(); else sendCalendar();
  }
  // at the next local midnight (a second after, so the clock is surely in the new day) Today reads the new day
  let midnight = null;
  function armMidnight() {
    const t = now();
    midnight = setTimeoutFn(() => { midnight = null; calendarPoller.kick(); armMidnight(); }, dayBounds(new Date(t)).to.getTime() - t + 1000);
  }
  armMidnight();
  sendCalendar();   // none until signed in

  // a meeting clicked in Today or in the Calendar tab, or a reminder's: each keeps the meetings it last read, whole; the
  // reminders' read reaches 10 minutes past midnight after 11:50 PM, past Today's
  const meetingOf = (id) => cal.meetings.find((m) => m.id === id) || calendarTab.meetings().find((m) => m.id === id)
    || (cal.remind || []).find((m) => m.id === id);
  const openOutside = async (url) => { if (url) await vscode.env.openExternal(vscode.Uri.parse(url)); };
  /** The meeting chat of a join link: the id in it, else a meeting chat with the same link, loaded or in up to 5 pages of his. */
  async function meetingChatId(joinUrl) {
    const inLink = chatIdFromJoinUrl(joinUrl);
    if (inLink) return inLink;
    const same = (c) => !!(c && c.onlineMeetingInfo && c.onlineMeetingInfo.joinWebUrl === joinUrl);
    const loaded = s.chats.find(same);
    if (loaded) return loaded.id;
    let next = `/me/chats?$filter=${encodeURIComponent("chatType eq 'meeting'")}&$top=50`;
    for (let i = 0; i < 5 && next; i++) {
      const r = await g.get(next);
      const hit = ((r && r.value) || []).find(same);
      if (hit) return hit.id;
      next = (r && r['@odata.nextLink']) || null;
    }
    return null;
  }
  /** A meeting's chat in a conversation tab. False when it has none he can open: the click then shows the meeting's card.
   *  Undefined for a meeting that is gone. */
  async function openMeetingChat(id) {
    const m = meetingOf(id);
    if (!m) return undefined;
    if (!mayChat(m, noChat.has(m.id))) return false;
    try {
      const chatId = await meetingChatId(m.joinUrl);
      if (chatId) {
        await g.get(`/chats/${encodeURIComponent(chatId)}`);   // one he can open: Graph refuses the others
        conversations.open({ kind: 'chat', id: chatId, name: m.title || undefined });
        return true;
      }
    } catch (e) {
      // a chat Graph doesn't have, or won't show him, is remembered; any other failure only falls back this time
      if (!(e && (e.status === 403 || e.status === 404))) { onPollError(e); return false; }
    }
    noChat.add(m.id);
    calendarTab.redraw();   // its card has no Open chat from now on
    return false;
  }
  /** A meeting row's click in Today: its chat, else its card in the Calendar tab, on the day Today shows. */
  async function openMeeting(id) { if (await openMeetingChat(id) === false) openCalendar(dayShown(), id); }
  /** The card's Open in Outlook: the meeting in Outlook on the web. */
  async function openOutlook(id) { const m = meetingOf(id); if (m) await openOutside(m.webLink); }
  async function joinMeeting(id) { const m = meetingOf(id); if (m) await openOutside(m.joinUrl); }
  /** Join clicked in Today or the Calendar tab's card: the meeting's reminders end too (note 313). */
  async function joinClicked(id) {
    if (reminders) reminders.host.joined(id).catch(log);
    await joinMeeting(id);
  }

  // ---- meeting reminders (note 313): a host per account, its state in that account's own folder. On while signed in
  // with the calendar shown and allowed and teams.calendar.remind on; the companion (Agentic Works Audio) is asked for
  // by its commands, wherever it runs
  const REMIND = '_agenticWorks.notify.remind', ANSWERS = '_agenticWorks.notify.answers';
  // Found by running one of its commands, as the Agents part's voice host does: that activates Agentic Works Audio
  // (onCommand), which getCommands wouldn't list until something else had. Found stays found until a call says the
  // command is gone; not found is asked again after COMPANION_RETRY_MS.
  const COMPANION_RETRY_MS = 5 * 60000;
  const notFound = (e) => /not found/i.test(String((e && e.message) || e));
  let companionFound = false, companionAsked = null;
  const companionCall = async (cmd, ...args) => {
    try { return await vscode.commands.executeCommand(cmd, ...args); }
    catch (e) { if (notFound(e)) { companionFound = false; companionAsked = null; } throw e; }
  };
  const companion = {
    has: async () => {
      if (companionFound) return true;
      if (companionAsked !== null && now() - companionAsked < COMPANION_RETRY_MS) return false;
      companionAsked = now();
      try { await vscode.commands.executeCommand(ANSWERS, []); companionFound = true; }
      catch (e) { companionFound = !notFound(e); }   // another failure: it is there, it failed
      return companionFound;
    },
    remind: (r) => companionCall(REMIND, r),
    answers: (keys, here) => companionCall(ANSWERS, keys, here),
  };
  const DIALOG = { Join: 'join', 'Snooze 5m': 'snooze', Dismiss: 'dismiss' };
  /** The start-time dialog without the companion: Snooze 5m is its close affordance, so VS Code adds no Cancel, and
   *  Escape counts as Snooze 5m. */
  async function remindDialog(r) {
    const items = [...(r.joinable ? [{ title: 'Join' }] : []), { title: 'Snooze 5m', isCloseAffordance: true }, { title: 'Dismiss' }];
    const pick = await vscode.window.showInformationMessage(r.text, { modal: true }, ...items);
    return DIALOG[pick && pick.title] || 'snooze';
  }
  const remindOn = () => signedInNow() && calendarAccess() === 'allowed' && cfg('calendar.remind') !== false;
  const remindersDir = (id) => path.join(configDir, 'teams', 'reminders', crypto.createHash('sha1').update(String(id)).digest('hex'));
  /** The signed-in account's host, made when Microsoft has said who it is (meFetched: never on the account cached from
   *  the last run, which a start offline still holds); one already running for it is kept. */
  function startReminders() {
    const id = meFetched && s.me && s.me.id;
    if (!id || disposed || (reminders && reminders.id === id)) return;
    stopReminders();
    const dir = remindersDir(id);
    const store = createReminderStore({ dir, watch: deps.watch, now });
    const host = createReminderHost({
      store, meetings: () => cal.remind, on: remindOn, now, focused: isFocused, companion, modal: remindDialog, log,
      timers: { setInterval: setIntervalFn, clearInterval: clearIntervalFn },
      join: (mid) => joinMeeting(mid),
      onBadge: (value, tooltip) => { remindBadge = { value, tooltip }; showBadge(); },
    });
    reminders = { id, dir, store, host, offBells: store.onChange(redrawBells) };   // another window's change redraws this one's bells
    host.tick();
  }
  /** Sign-out, another account, the window closing: the host stops and its badge share goes; the folder stays. */
  function stopReminders() {
    if (!reminders) return;
    const r = reminders; reminders = null;
    r.host.stop(); r.store.dispose();
    remindBadge = { value: 0, tooltip: '' }; showBadge();
  }
  function remindTick() { if (reminders) reminders.host.tick(); }

  /** The meetings as the pages get them, each with its bell: null with reminders off, no store, or a meeting that has
   *  ended (or lasts all day), else on, off or seriesOff by the account's silenced lists (read once for the lot). */
  function meetingViews(list) {
    const st = reminders && remindOn() ? reminders.store.state() : null, at = now();
    return list.map((m) => meetingView(m, st && !m.allDay && m.end > at ? bellOf(m, st) : null, noChat.has(m.id)));
  }
  /** A bell clicked in Today or the card. `does` is what he picked there, with a series' question already answered in the
   *  page (bell.js): silence or unsilence this meeting, or silenceSeries or unsilenceSeries. Async, so that a list that
   *  can't be written goes to the log from either page. */
  async function bellClicked(id, does) {
    if (!reminders || !remindOn()) return;
    const m = meetingOf(id), { store } = reminders;
    if (!m) return;
    if (does === 'silence') store.silence(id);
    else if (does === 'unsilence') store.unsilence(id);
    else if (does === 'silenceSeries' && m.seriesId) store.silenceSeries(m.seriesId);
    else if (does === 'unsilenceSeries' && m.seriesId) store.unsilenceSeries(m.seriesId);
    else return;
    redrawBells();
    remindTick();
  }
  function redrawBells() { sendCalendar(); calendarTab.redraw(); }

  /** Calendar ↗ and Teams: Open Calendar; with teams.calendar.show off there is no tab. At a day, and there at a meeting's
   *  card, when a line of Today's asks. */
  function openCalendar(day, meeting) { if (calendarShown()) calendarTab.open(day, meeting); }
  /** A time-off line in Today: its day in the calendar, and what it said is seen. */
  function openTimeOff(id) {
    const r = timeOffNews.find(id);
    if (r) { openCalendar(r.from); timeOffNews.see(id); }
  }
  sidebar.onCalendar(({ type, id, does }) => {
    const run = { allowCalendar: sidebarAllowCalendar, openMeeting: () => openMeeting(id), joinMeeting: () => joinClicked(id), bell: () => bellClicked(id, does), openCalendar: () => openCalendar(), openTimeOff: () => openTimeOff(id), seeTimeOff: () => timeOffNews.see(id) }[type];
    Promise.resolve().then(run).catch(log);
  });
  // the sidebar coming into sight reads Today; the poller is stopped while signed out or after a 403, and the read
  // itself asks for the setting on and the calendar allowed
  sidebar.onShown(() => { calendarPoller.kick(); statusPoller.soon(); });   // and people's status, not read while out of sight

  function teamRows() {
    return s.teams.map((t) => ({ id: t.id, name: t.name, channels: t.channels.map((c) => ({ id: c.id, name: c.name, mention: calledIn(`channel:${t.id}/${c.id}`) })) }));
  }
  async function pollTeams() {
    if (!channelsOn()) return;
    const g0 = gen;
    let teams;
    try { teams = await api.joinedTeams(g); }
    catch (e) {
      // a login without the channel permissions: chats still work, and the Teams section says why
      if (e && e.status === 403) { s.channels = 'forbidden'; sidebar.update({ channels: s.channels }); needs.render(); return; }
      throw e;
    }
    const out = [];
    for (const t of teams) {
      const chans = await api.channels(g, t.id);
      out.push({ id: t.id, name: t.displayName, channels: chans.map((c) => ({ id: c.id, name: c.displayName })) });
    }
    out.sort((a, b) => a.name.localeCompare(b.name));
    if (g0 !== gen) return;
    s.teams = out;
    sidebar.update({ teams: teamRows(), teamsLoaded: true });
    needs.render();   // a channel row's name follows the teams list
    saveLists();
  }
  const teamsPoller = addPoller(pollTeams, TEAMS_MS);
  // A channel row of Needs you (note 620), on the channel pass: the message that keeps it there, deleted, gone (404) or
  // in a team he has left (403), takes it out; else his newest reply in its thread, or post in the channel, answers it
  async function checkChannel(c, me, alive) {
    let message;
    try { message = await api.channelMessage(g, c.teamId, c.channelId, c.messageId, c.replyToId); } catch (e) {
      if (e && (e.status === 403 || e.status === 404)) { needs.gone(c.key, c.messageId, alive); return; }
      throw e;
    }
    if (message && message.deletedDateTime) { needs.gone(c.key, c.messageId, alive); return; }
    const replies = await api.postReplies(g, c.teamId, c.channelId, c.postId, { top: 20 });
    const { posts } = await api.channelMessages(g, c.teamId, c.channelId, { top: 20 });
    // the posts only, not their replies: a reply of his under another post doesn't answer (note 620's known limits)
    const his = (list) => list.filter((m) => fromPerson(m) && m.from.user.id === me.id).map((m) => m.createdDateTime).reduce(later, null);
    const post = his(posts), newest = later(his(replies), post);
    if (newest) needs.channelAnswered(c.key, c.messageId, newest, alive, post);
  }
  async function pollMentions() {
    if (!channelsOn()) return;
    const g0 = gen;
    const before = mentions.flagged().join();
    const me = await ensureMe();
    // a Sign Out (or a settings change) while /me was asked: the claim below would write into the folder it emptied
    if (g0 !== gen) return;
    // Needs you writes only while this pass is the window's, and the folder still this account's, as in pollChats
    const alive = () => g0 === gen && needsStore.accountId() === me.id;
    const claimed = needs.claim(me.id);   // a folder that names no account (Sign Out in another window) is this window's again
    await scanChannelMentions({ api, g, me, state: mentions, since: claimed ? needsStore.since() : null, onMention: (hit) => needs.mention(hit, me.id, alive),
      lateBy: (key, mention) => lateBy(needs.record(key), mention), log });
    if (g0 === gen) conversations.channelsShown();   // one found in a channel whose tab is in front of him is read already
    if (mentions.flagged().join() !== before) sidebar.update({ teams: teamRows() });
    // the channel rows, one at a time. As a chat's read in pollChats: throttled, Microsoft out of reach, or the sign-in
    // lost stops the rest, and the pass fails once the check in flight ends; any other failure skips only its channel,
    // logged unless it is one he can't read any more or that is gone (403, 404). One that goes may leave the row to one
    // from before it (note 612), which is checked in the same pass
    const checked = new Set(), idOf = (c) => `${c.key} ${c.messageId}`;
    const unchecked = () => (claimed ? needs.channelsToCheck().filter((c) => !checked.has(idOf(c))) : []);
    let toCheck = unchecked(), stop = null;
    while (toCheck.length) {
      const c = toCheck.shift(); checked.add(idOf(c));
      // channels refused meanwhile (the first pass starts with the teams list) leave the rows unchecked: a login without
      // the channel permissions is refused (403) as a team he left would be, and would take out every window's rows
      if (g0 !== gen || !channelsOn()) break;
      try { await checkChannel(c, me, alive); } catch (e) {
        if (stopsReads(e)) { stop = e; break; }
        if (!(e && (e.status === 403 || e.status === 404))) log(e);
      }
      if (!toCheck.length) toCheck = unchecked();
    }
    needs.render();
    if (stop) throw stop;
    if (g0 === gen) tldrAfterPoll();   // the rows' TL;DRs (note 630), as after a chat poll
  }
  const mentionPoller = addPoller(pollMentions, MENTIONS_MS);

  // A run's read throttled, Microsoft out of reach, or the sign-in lost (note 630): as every other reader here, the
  // round stops there, and no run goes until a poll ends. Only the pass's own reads hold it: the pollers' s.throttle
  // is one slot for them all, which a tab closed while throttled leaves set
  let tldrHeld = false;
  /** After a poll that ends: the hold ends, and the pass goes. */
  function tldrAfterPoll() {
    tldrHeld = false;
    tldrPass.kick().catch(tldrLog);
  }
  /** A row left unjudged (note 610), counted by why: `teams.<rule>.unjudged.<why>`, keyed as every count of a row is,
   *  by its key and the time of the message that put it there (a TL;DR item's `key` and `at`). Nothing of talk's run, nor
   *  of one that was to judge once more (`judged`): the row has its verdict, or waits for a run of its own. */
  const countUnjudged = (item, why) => { if (!item.talk && !item.judged) counts.add(`teams.${item.rule}.unjudged.${why}`, `${item.key}|${item.at}`); };
  // A TL;DR run could go now (note 630): the switch on, signed in as someone known and no Sign Out begun (its first
  // step marks it, before its awaits), nothing held, and the Agents part able to run one. Its command missing (the
  // part off, or not installed) throws or answers nothing: not ready, either way
  async function tldrReady() {
    // the Sign Out mark is every window's, by intent: after a Sign Out in any window, none sends his messages to a
    // model until he signs in again
    const can = () => tldrOn() && !s.signedOut && !userOut() && !!s.me && !tldrHeld;
    if (!can()) return false;
    try {
      const r = await vscode.commands.executeCommand('perch.itemLinesReady');
      // the day's runs used (note 610): with the filter on, each row waiting on a run for the message that put it there
      // stays in Needs you unjudged, and is counted so (once a day, as every count)
      if (r && r.ok !== true && r.cap === true && foldOn()) for (const item of needs.tldrWanted()) countUnjudged(item, 'cap');
      // looked at again: a claim makes the claims folder, which a Sign Out while the answer came has just removed
      return !!(r && r.ok === true) && can();
    } catch (e) { return false; }
  }
  /**
   * One conversation's TL;DR (note 630): its newest part read (a chat's newest 50 messages; a channel's post that
   * mentions him and its newest 50 replies), and other people's messages after his last, hidden, handed to the Agents
   * part, the message that put the row there marked; with them his last, apart (`last`), which they may answer. Its lines are kept unless the account signed out, or changed, or
   * the switch went off, meanwhile, and only if the answer is of the shape this build keeps.
   *
   * The filter (note 610): with it on (foldOn) the run is asked to judge, and its verdict on that message is
   * kept with the lines (verdictOf). A run for that message, not talk's, that leaves the row unjudged is then counted
   * by why: the message not read whole, no verdict this build keeps, or no run made (no lines, not kept, or thrown).
   * One stopped by a Sign Out or a switch meanwhile is his doing, not a failure, and isn't, however it ends (Ruling 9).
   */
  async function runTldr(item) {
    const g0 = gen;
    const judge = foldOn();
    // the run is still the window's: the switch on, the part not stopped, no Sign Out begun or ended. Known before /me
    // is, so a throw while it is asked can be weighed too; alive, below, adds that the folder is still his account's
    const live = () => tldrOn() && !disposed && g0 === gen && !userOut();
    // counted only while the run is live and the filter still on, looked at when it is counted
    const unjudged = (why) => { if (judge && foldOn() && live()) countUnjudged(item, why); };
    let me, read;
    try {
      me = await ensureMe();
      read = await tldrRead(item);
    } catch (e) {
      if (stopsReads(e)) tldrHeld = true;   // the round's other runs would each read into it: held, as above
      unjudged('failed');
      throw e;
    }
    // the switch off, a Sign Out begun (as in tldrReady), or ended, or the folder another account's: nothing more of
    // this run; nor once the part has stopped (disposed), when the pass says nothing of it
    const alive = () => live() && needsStore.accountId() === me.id;
    const gone = () => ({ none: tldrOn() ? 'signed out meanwhile' : 'switched off' });
    const messages = tldrMessages(read, me.id, hideShort, item.reasonId);
    if (!messages.length) return { none: 'nothing from others after his last message' };
    if (!alive()) return gone();   // an account gone while it read: nothing of it is run
    // the finer kinds (a one-to-one, a group's, a meeting's) only when judging: an older Agents part knows none of them
    const kind = judge ? item.kind : item.kind === 'channel' ? 'channel' : 'chat';
    const last = lastOfHis(read, me.id, hideShort);
    let answer;
    try {
      answer = await vscode.commands.executeCommand('perch.makeItemLines', { key: 'teams:' + item.key, name: item.name, unit: 'message', kind,
        me: me.displayName, messages, judge, part: 'teams', trigger: item.talk ? 'talk' : 'reason',
        ...(last ? { last } : {}) });
    } catch (e) { unjudged('failed'); throw e; }
    if (!answer || !Array.isArray(answer.lines)) {
      if (alive()) unjudged('failed');   // refused as he signed out, or switched it off: his doing
      return { none: (answer && answer.none) || 'no answer' };
    }
    if (!alive()) return gone();
    // the Agents part ships apart from Teams: an answer is kept only in the shape the folder's TL;DRs are drawn in
    if (!tldrShape(answer)) { unjudged('failed'); return { none: 'an answer of another shape' }; }
    const verdict = judge ? verdictOf(item, answer, read, me.id) : null;
    // one that lets the message go (notes 610, 612): what the run read under that goes with it
    const under = letsGo(item.rule, verdict) ? beneath(read, me.id, item, needsStore.since(), hideShort) : null;
    // not kept (the sign-in lost meanwhile, so no row shows, or a write the folder refuses): the run failed, and the
    // same newest message is tried again after ten minutes
    if (!needs.keepTldr(item.key, answer, alive, verdict, under)) { unjudged('failed'); return { none: 'not kept' }; }
    // asked to judge, and no verdict kept: the message that put the row there not read whole, or none this build keeps
    if (judge && !verdict) {
      if (answer.unjudged === 'not read') unjudged('notRead');
      else if (answer.unjudged === 'no verdict' || answer.verdict !== undefined) unjudged('noVerdict');
    }
    return { made: true };
  }
  /**
   * A run's verdict as the record keeps it (note 610): `asks` and `kind` as the Agents part answered them, `for` the
   * time of the message that put the row there, `at` when the answer was made, `to` that of the newest message it was made
   * from, and, by the messages the run `read`, what else has a say in where the row goes (marksOf). Null for an answer
   * with no verdict, or one not of the shape this build keeps.
   */
  function verdictOf(item, answer, read, meId) {
    const v = answer.verdict;
    if (!v || typeof v !== 'object') return null;
    const kept = Object.assign({ asks: v.asks, kind: v.kind, for: item.at, at: answer.at, to: answer.to }, marksOf(read, meId, item, v.kind, hideShort),
      answer.by === undefined ? null : { by: answer.by });
    return verdictShape(kept) ? kept : null;
  }
  /** A chat's newest 50 messages; a channel's post that mentions him, and its newest 50 replies. */
  async function tldrRead(item) {
    if (item.kind === 'channel') {
      // the key is channel:<teamId>/<channelId>; the mention's thread is its post
      const ids = item.key.slice('channel:'.length), slash = ids.indexOf('/');
      const teamId = ids.slice(0, slash), channelId = ids.slice(slash + 1);
      const postId = item.record.mention.postId || item.record.mention.id;
      const post = await api.channelMessage(g, teamId, channelId, postId);
      return [post].concat(await api.postReplies(g, teamId, channelId, postId, { top: 50 }));
    }
    return (await api.chatMessages(g, item.key.slice('chat:'.length), { top: 50 })).messages;
  }
  /**
   * A conversation's TL;DR (note 630) for Ask and the copies, by its Needs you record's key: the record's while it
   * reaches the message that put the row there (talk's runs wait 15 minutes, note 610, so it may be behind the newest),
   * the switch is on, the folder is this window's account's and its row shows by today's switches; else null.
   */
  function tldrOf(key) {
    if (!tldrOn() || !s.me || needsStore.accountId() !== s.me.id) return null;
    const stored = needsStore.get(key);
    // also once its row has left because he read it (note 620, "One alert"): the chat he has just opened keeps it. The
    // row's own, where a newer message was let go (notes 610, 612); and that message's, read by itself
    const unread = (x) => Object.assign({}, x, { done: null }), r = stored && Object.assign(unread(stored), { aside: unread(stored.aside) });
    const off = rulesOff(), row = r && foldOn() ? rowRecord(r, off) : r;
    const why = row && reasonOf(row, { mentionsOnly: mentionsOnly(), channelsOn: channelsOn(), off });
    return why ? recordTldr(row, why.message) : null;
  }
  /**
   * The TL;DRs in the files an agent reads (note 630), at each render of Needs you: after a change of its folder (this
   * window's or another's), a poll, or a switch. An open copy is written again when its TL;DR came, changed or went;
   * and the list of what needs him, while this account's rows show, Needs you has checked and the switch is on, is
   * written when its text changed: Needs you's rows, and none that the filter let go (note 610). Neither stops the
   * render: a write that fails is logged. After dispose(), neither.
   */
  function tldrFiles(v) {
    if (disposed) return;
    try { if (mirror.tldrChanged()) conversations.recopy(); } catch (e) { log(e); }
    try {
      if (v.drawn && v.checked && tldrOn()) mirror.writeList(listText(LIST_TITLE, v.drawn.filter((r) => !r.fold).map(listEntry), rulesOffNamed()));
    } catch (e) { log(e); }
  }
  /** A row in Needs you as the list names it, each one line: its name and the message that keeps it there, hidden as the
   *  copies are, and its ids; its TL;DR's lines are hidden already. */
  function listEntry(row) {
    const m = row.message;
    return {
      name: oneLine(hideShort(row.name || '')),
      ids: row.ref.kind === 'channel' ? `team id ${row.ref.teamId}, channel id ${row.ref.id}` : `chat id ${row.ref.id}`,
      line: oneLine(hideShort(`${m.from}, ${stampOf(m.time)}: ${m.text}`)),
      tldr: row.tldr && Object.assign({}, row.tldr, { lines: row.tldr.lines.map(oneLine) }),
    };
  }
  const getChannel = (teamId, id) => {
    const t = s.teams.find((x) => x.id === teamId); const c = t && t.channels.find((x) => x.id === id);
    return c ? { team: t.name, name: c.name } : undefined;
  };

  const copiesOpen = createCopiesOpen({ part: 'teams', dir: deps.copiesOpenDir || (deps.cacheDir ? path.join(deps.cacheDir, 'copies-open') : undefined) });
  const mirror = createMirror({ dir: copiesDir, currentFile, listFile: path.join(cacheDir, 'needs-you.teams'), enabled: () => cfg('agentFiles') !== false, holder, open: copiesOpen, log, tldrOf });
  // Copies written before they were hidden go, once; then the copies no window shows any more (a window that died with
  // tabs open), before any tab loads
  clearOnce(copiesDir, () => { try { mirror.clearAll(); } catch (e) { log(e); throw e; } });
  // the list of what needs him (note 630) is kept only while the copies and the TL;DR switch are on: one left from
  // before either went off while no window ran (another machine's settings, say) goes now
  if (cfg('agentFiles') === false || !tldrOn()) mirror.dropList();
  if (cfg('agentFiles') === false) chatNames.drop();
  try {
    const copies = [];
    for (const sub of ['chats', 'channels']) {
      let names = []; try { names = fs.readdirSync(path.join(copiesDir, sub)); } catch (_) { /* none */ }
      for (const n of names) if (n.endsWith('.teams')) copies.push(path.join(copiesDir, sub, n));
    }
    copiesOpen.sweep(copies);
  } catch (e) { log(e); }
  /**
   * For the Agents part (note 224, *A tab that read an item*): the Open chat spec of the conversation a copy of chirp's
   * holds, a .teams file under ~/.cache/agentic-works/copies/teams, or current.teams at the top of ~/.cache/agentic-works,
   * as its Ask would send it; null for any other file. Only the copy's head is read.
   */
  const itemChatOfFile = async (file) => {
    if (typeof file !== 'string' || !file) return null;
    const abs = path.resolve(file), rel = path.relative(copiesDir, abs);
    const inCopies = !!rel && !rel.startsWith('..') && !path.isAbsolute(rel) && abs.endsWith('.teams');
    if (!inCopies && abs !== path.resolve(currentFile)) return null;
    let text = '';
    try { const fd = fs.openSync(abs, 'r'); try { const b = Buffer.alloc(4096); text = b.toString('utf8', 0, fs.readSync(fd, b, 0, b.length, 0)); } finally { fs.closeSync(fd); } } catch (_) { return null; }
    let meId = s.me ? s.me.id : null;
    if (!meId) { try { const me = await ensureMe(); meId = me && me.id; } catch (_) { /* offline: the name may count me */ } }
    return openChat.specOfFile(text, { getChat: (id) => s.chats.find((c) => c.id === id), meId });
  };
  // the open tabs, for a host that switches chirp off and on again in one window (Agentic Works)
  const saved = createSavedTabs({ state: context.workspaceState, key: OPEN_TABS_KEY, viewType: VIEW_TYPE, tabGroups: vscode.window.tabGroups, graceMs: deps.restoreGraceMs, handOverMs: deps.handOverMs });
  let switchingOff = false;   // confirmStop said yes: dispose closes the tabs, which a window closing leaves to VS Code
  const conversations = new Conversations({
    services: context.services, saved, faces, photosDir, prefs: context.globalState, chatEveryMs: deps.chatEveryMs, sleep: deps.sleep, downloadsDir: deps.downloadsDir, tempDir: deps.tempDir, api, g, mirror, hide: hideShort, log, isFocused: isThere, extensionUri: context.extensionUri, tldrOf,
    me: ensureMe, meId: () => (s.me ? s.me.id : null), signedIn: signedInNow, signedOut: userOut, tenantId: () => auth.tenantId(),
    getChat: (id) => s.chats.find((c) => c.id === id), getChannel,
    personIn: (id) => { const c = s.chats.find((x) => x.id === id), p = c && s.me && model.personOf(c, s.me.id); return p ? p.id : null; },
    statusOf: (userId) => status.of(userId),
    addPoller: (run, everyMs) => addPoller(run, everyMs),
    onFront: (ref) => sidebar.front(ref),
    onOpened: (key) => { mentions.clear(key); sidebar.update({ chats: chatRows(), teams: teamRows() }); },
    onRead: chatRead, onMarkRefused: visitRefused, markWaits,
    // a channel's tab in front of him: its mention is read, if the tab shows it (note 620, "One alert")
    onChannelShown: (key, has) => needs.channelShown(key, has),
    // his answer from the part's own box takes the row out at once: a chat's, or a channel's (a new post, or a reply in
    // the mention's thread); the next poll confirms it
    onSent: (target, msg) => needs.answered(target, (msg && msg.createdDateTime) || new Date(now()).toISOString()),
  });
  sidebar.onOpen((ref) => { try { conversations.open(ref); } catch (e) { log(e); } });
  sidebar.onOpenChat((ref, name) => conversations.openChatOf(ref, name).catch((e) => { log(e); return "Couldn't open its chat; see the Teams output."; }));
  // the Jira part's link rules (which links its tickets and pages are): asked now; again 2, 5, 15 and 45 s on, as the Jira
  // part, starting with this window, signs in and checks Confluence (note 411); then every few minutes; and a tab asks
  // again when it comes into view
  const askLinkRules = () => conversations.refreshLinkRules().catch((e) => log(e));
  askLinkRules();
  const linkSoon = ASK_SOON_MS.map((ms) => { const t = setTimeoutFn(askLinkRules, ms); if (t && t.unref) t.unref(); return t; });
  const linkTimer = setIntervalFn(askLinkRules, ASK_EVERY_MS);
  if (linkTimer && linkTimer.unref) linkTimer.unref();

  /** The settings changed: stop, rebuild the sign-in, and sign in again silently if the new method has a session. */
  async function onSettings() {
    if (cancelSignIn) cancelSignIn();
    gen++;
    for (const p of pollers) p.stop();
    stopWatching();
    buildAuth();
    s.signedOut = false;
    await startUp();
  }
  async function startUp() {
    if (userOut()) { s.signedOut = false; return signedOut(); }
    try { await auth.accessToken(); } catch (e) {
      if (e instanceof SignInNeeded) { s.signedOut = false; return signedOut(); }
      // Microsoft out of reach, or asking to wait (the pollers show that themselves): the pollers back off. Signed in
      // without authenticated(), maybe as someone new (a settings change): the first poll that reaches Microsoft learns
      // who it is, and ensureMe() shows their Needs you
      if (stopsReads(e)) {
        if (e instanceof Offline) setStatus({ kind: 'offline', text: OFFLINE });
        meFetched = false; return signedIn();
      }
      log(e); s.signedOut = false; signedOut();
      return setStatus({ kind: 'error', text: `chirp couldn't sign in: ${e && e.message}` });
    }
    try { await authenticated(); } catch (e) {
      onPollError(e);
      // who it is wasn't learnt: Microsoft out of reach, or asking to wait. Signed in all the same, as above, so the
      // pollers start, back off, and the first poll that gets through learns it
      if (stopsReads(e) && !(e instanceof SignInNeeded)) { meFetched = false; signedIn(); }
    }
  }

  // other parts' sign-in (note 320); a context without services (Teams' own tests) offers nothing
  if (context.services) context.subscriptions.push(context.services.offer('microsoftSignIn', signInService));
  context.subscriptions.push(
    vscode.window.registerWebviewViewProvider('chirp.sidebar', toldSideBar(context, 'chirp.sidebar', sidebar), { webviewOptions: { retainContextWhenHidden: true } }),
    // a window coming forward also checks the reminders: the start-time dialog shows in the window in front (note 313)
    vscode.window.onDidChangeWindowState((w) => { if (w.focused) { for (const p of pollers) p.kick(); conversations.onFocus(); remindTick(); } }),
    vscode.window.registerWebviewPanelSerializer(VIEW_TYPE, { deserializeWebviewPanel: async (panel, state) => conversations.restore(panel, state) }),
    // the Calendar tab, as it was at the reload; with teams.calendar.show off it isn't brought back
    vscode.window.registerWebviewPanelSerializer(CALENDAR_VIEW, { deserializeWebviewPanel: async (panel) => (calendarShown() ? calendarTab.restore(panel) : panel.dispose()) }),
    vscode.commands.registerCommand('chirp.openCalendar', () => openCalendar()),
    vscode.workspace.onDidChangeConfiguration((e) => {
      // a change that leaves the sign-in settings as they were (Use a Company Microsoft App's own writes) is not a restart
      if (e.affectsConfiguration('teams.signIn') && !writingApp && signInKey() !== builtKey) onSettings().catch(log);
      // off means the plain-text chats go too, and the list of what needs him; on again, the render writes the list
      if (e.affectsConfiguration('teams.agentFiles')) { if (cfg('agentFiles') === false) { mirror.clearAll(); chatNames.drop(); } else needs.render(); }
      // the rows follow the switches at once, with no poll, and a row one of them brings back is given its TL;DR
      if (e.affectsConfiguration('teams.needsYou')) { needs.render(); tldrPass.kick().catch(tldrLog); }
      if (e.affectsConfiguration('teams.calendar')) { if (!calendarShown()) calendarTab.close(); calendarChanged(); redrawBells(); remindTick(); }
      if (e.affectsConfiguration('teams.status')) statusSetting().catch(log);
      // the TL;DR switch (note 630), at once too: on, the tooltips show the TL;DRs kept, and the missing ones are made;
      // off, the list goes, and the render writes the open copies again without their TL;DRs. The filter (note 610)
      // likewise: rows leave, or come back, by the verdicts kept, with no run for a verdict alone
      if (e.affectsConfiguration('agents.needsYouTldr') || e.affectsConfiguration('agents.needsYouFilter') || e.affectsConfiguration('agenticWorks.agents')) {
        if (!tldrOn()) mirror.dropList();
        needs.render(); tldrPass.kick().catch(tldrLog);
      }
    }),
    // the switch is the user's own setting, so these write it for all their windows
    vscode.commands.registerCommand('chirp.countEveryMessage', () => setNeeds('mentionsOnly', false)),
    vscode.commands.registerCommand('chirp.countMentionsOnly', () => countMentionsOnly()),
    vscode.commands.registerCommand('chirp.activeConversationFile', () => conversations.activeConversationFile()),
    vscode.commands.registerCommand('chirp.closePicture', (file) => conversations.pictures.close(file)),   // the Close of a picture's tab
    vscode.commands.registerCommand('chirp.itemChatOfFile', (file) => itemChatOfFile(file).catch(() => null)),
    // { signIn: true }: the root's Connections page, signing in with the tool that keeps the token file (refresh, below)
    vscode.commands.registerCommand('chirp.refresh', (opts) => refresh(opts)),
    // for Agentic Works' Connections page; not in package.json, so not in the palette
    vscode.commands.registerCommand('chirp.connectionState', (opts) => connectionState(opts)),
    vscode.commands.registerCommand('chirp.focusFilter', () => sidebar.focusFilter()),
    // { inPlace: true }: Agentic Works' Get started, which shows the code itself (chirp.signInCode); anything else is ignored
    vscode.commands.registerCommand('chirp.signIn', (o) => signIn({ inPlace: !!(o && o.inPlace === true) })),
    // the device code while one waits to be entered, else null: for the page that shows it in place (never logged)
    vscode.commands.registerCommand('chirp.signInCode', () => (s.signIn && s.signIn.stage === 'code'
      ? { userCode: s.signIn.userCode, verificationUri: s.signIn.verificationUri } : null)),
    // the view's Sign In button; not in package.json, so not in the palette
    vscode.commands.registerCommand('chirp.viewSignIn', () => viewSignIn()),
    vscode.extensions.onDidChange(() => { showConnectionsLink().catch(log); }),
    vscode.commands.registerCommand('chirp.signOut', () => signOut()),
    vscode.commands.registerCommand('chirp.enableChannels', () => enableChannels()),
    // the sidebar's offer to show people's status; not in package.json, so not in the palette
    vscode.commands.registerCommand('chirp.allowStatus', () => allowStatus().catch(log)),
    vscode.commands.registerCommand('chirp.hideStatusOffer', () => hideStatusOffer().catch(log)),
    vscode.commands.registerCommand('chirp.cancelSignIn', () => { if (cancelSignIn) cancelSignIn(); }),
    vscode.commands.registerCommand('chirp.findPeople', (query) => findPeople(query)),
    vscode.commands.registerCommand('chirp.startChat', (userId, name) => startChat(userId, name)),
    vscode.commands.registerCommand('chirp.copyAdminLink', () => vscode.env.clipboard.writeText(adminConsentLink(app.clientId, app.tenant))),
    vscode.commands.registerCommand('chirp.useCompanyApp', () => useCompanyApp()),
    vscode.commands.registerCommand('chirp.copyCode', async () => {
      if (!s.signIn || s.signIn.stage !== 'code') return;
      await vscode.env.clipboard.writeText(s.signIn.userCode);
      await vscode.env.openExternal(vscode.Uri.parse(s.signIn.verificationUri));
    }),
    out,
  );

  // ---- a company's own app: its two IDs come from IT, entered in a form in the Teams view (Sean, 2026-11-24: no
  // input box at the top of the window). The form shows while signed out; signed in, the command says to sign out first.
  const SIGN_OUT_FIRST = 'Sign out first to change the app Teams signs in with.';
  /** Teams: Use a Company Microsoft App…: reveals the Teams view with the form open and focused. */
  async function useCompanyApp() {
    if (!s.signedOut && accountRow()) { Promise.resolve(vscode.window.showInformationMessage(SIGN_OUT_FIRST)).catch(log); return; }
    if (cancelSignIn) cancelSignIn();   // a sign-in waiting with the old app ends, so the signed-out page (and the form) shows
    await Promise.resolve(vscode.commands.executeCommand('workbench.view.extension.chirp')).catch(() => { /* no Teams view */ });
    sidebar.openAppForm();
  }
  /**
   * The form's Save and sign in: checks both IDs (the same checks the settings get), writes them for the user, and
   * signs in with the app. What's wrong goes back to the form, by field; nothing is written unless both are right.
   */
  async function setCompanyApp({ clientId, tenant } = {}) {
    const id = String(clientId == null ? '' : clientId).trim(), t = String(tenant == null ? '' : tenant).trim();
    const errors = {};
    const idProblem = clientIdProblem(id, { required: true }), tenantBad = tenantProblem(t, { required: true });
    if (idProblem) errors.clientId = idProblem;
    if (tenantBad) errors.tenant = tenantBad;
    if (idProblem || tenantBad) { sidebar.appFormResult({ ok: false, errors }); return false; }
    const conf = vscode.workspace.getConfiguration('teams');
    writingApp = true;   // one restart for both settings, here, rather than one per write
    try {
      await conf.update('signIn.clientId', id, vscode.ConfigurationTarget.Global);
      await conf.update('signIn.tenant', t, vscode.ConfigurationTarget.Global);
    } catch (e) {
      log(e);
      sidebar.appFormResult({ ok: false, errors: { save: `Couldn't save the settings: ${(e && e.message) || e}` } });
      return false;
    } finally { writingApp = false; }
    sidebar.appFormResult({ ok: true });
    if (signInKey() !== builtKey) await onSettings();
    if (s.signedOut) await signIn();   // the new app may already have a session (set before, in another window)
    return true;
  }
  sidebar.onUseCompanyApp((m) => { setCompanyApp(m).catch(log); });

  /** People whose name or mail starts with what was typed, for a chat the filter didn't find. */
  async function findPeople(query) {
    const q = String(query || '').trim();
    if (q.length < 2 || s.signedOut) return;
    try {
      const me = await ensureMe();
      const found = await api.findPeople(g, q);
      sidebar.update({ people: { query: q, results: found.filter((x) => x.id !== me.id).map((x) => ({ id: x.id, name: x.displayName || x.mail || x.id, mail: x.mail || '' })) } });
    } catch (e) {
      if (e && e.status === 403) return sidebar.update({ people: { query: q, results: [], error: "chirp can't search people with this login." } });
      onPollError(e);
    }
  }
  /** Opens a 1:1 with someone: Graph hands back the existing chat if there is one, else makes a new, empty one. */
  async function startChat(userId, name) {
    if (!userId || s.signedOut) return;
    try {
      const me = await ensureMe();
      const chat = await api.startChat(g, me.id, userId);
      sidebar.update({ people: null });
      conversations.open({ kind: 'chat', id: chat.id, name: name || undefined });
    } catch (e) {
      if (e && e.status === 403) return setStatus({ kind: 'error', text: "chirp can't start chats with this login." });
      onPollError(e);
    }
  }

  /** One request to Microsoft, or one retry while signed out (never after the user's Sign Out), waited for up to FRESH_MS. */
  async function askMicrosoft() {
    if (s.signedOut) {
      if (userOut()) return;
      try { await auth.accessToken(); await authenticated(); markAnswer(); } catch (e) { if (!(e instanceof Offline)) markAnswer(); }
      return;
    }
    try {
      await api.me(g);
      if (s.status && s.status.kind === 'offline') setStatus(null);
      markAnswer();
    } catch (e) {
      if (e && (e.status === 429 || e.status === 503)) { markAnswer(); chatPoller.kick(); return; }   // the poller notes the throttle
      if (!(e instanceof Offline) && !(e instanceof GraphTimeout)) markAnswer();
      onPollError(e);
    }
  }
  /** The answer to chirp.connectionState: { fresh: true } asks Microsoft first; a plain ask answers from what chirp last
   *  heard, and kicks the chats poller (not waited for) when that is older than its poll. Never throws. */
  async function connectionState(opts) {
    try {
      if (opts && opts.fresh === true) {
        let timer;
        await Promise.race([askMicrosoft(), new Promise((r) => { timer = setTimeout(r, FRESH_MS); })]).finally(() => clearTimeout(timer));
      } else if (!s.signedOut && (conn.asOf === null || Date.now() - conn.asOf > CHAT_LIST_MS)) chatPoller.kick();
    } catch (e) { log(e); }
    try { return { rows: [connectionRow()] }; } catch (e) { log(e); return { rows: [{ id: 'teams', state: 'unchecked' }] }; }
  }

  /** The view's Refresh, and the root's. { signIn: true } (only the root's Connections page passes it, for its Sign In with
   *  a tools row that keeps the token file) first clears a Sign Out made in the view, as the view's Sign In does. */
  async function refresh(opts) {
    if (opts && opts.signIn === true) await clearSignOut();
    if (s.signedOut) { if (userOut()) return; try { await auth.accessToken(); await authenticated(); } catch (_) { return; } return; }
    try { await guarded(pollChats)(); } catch (_) { /* offline: shown as a status (guarded); a 429 or 503 is dropped here, not backed off: only the poller's own runs back off */ }
    // Today too, after the chats, whose answer stands for both (one Refresh, one rise of chirp.connection); after a
    // 403, reading starts again
    if (cal.forbidden) return resumeCalendar();
    try { await pollCalendar(); } catch (e) { if (!(e && (e.status === 429 || e.status === 503))) onPollError(e); }
  }
  function dispose() {
    disposed = true;   // first: nothing of the TL;DRs lands after this (note 630)
    // switched off, nothing keeps current.teams or the list of what needs him (note 630) up to date, so both go; the
    // Calendar tab goes too (it holds this account's meetings and its clicks would reach this activation)
    if (switchingOff) { saved.switchOff(() => conversations.closeAll()); calendarTab.close(); mirror.dropCurrent(); mirror.dropList(); chatNames.drop(); } else saved.windowClosing();
    clearIntervalFn(linkTimer); for (const t of linkSoon) clearTimeoutFn(t);
    saved.dispose(); conversations.dispose(); calendarTab.dispose(); newMeeting.dispose(); holder.dispose();
    if (offFaces) (offFaces.dispose || offFaces)();
    sidebar.dispose();
    for (const p of pollers) p.stop(); stopWatching();
    if (midnight !== null) { clearTimeoutFn(midnight); midnight = null; }
    tldrPass.dispose(); needs.dispose(); needsStore.dispose(); stopReminders(); timeOffNews.stop();
    setSignedIn(false);
  }

  // the lists from the last run show at once; the first polls replace them
  // a list saved before the texts in it were hidden is not shown, and goes from the state, once
  let cached = context.globalState.get(LISTS_KEY);
  if (cached && cached.hidden !== 1) { cached = undefined; context.globalState.update(LISTS_KEY, undefined); }
  if (cached) {
    s.me = cached.me || null; if (faces && s.me) faces.setMe(s.me.id); s.chats = cached.chats || []; s.teams = cached.teams || [];
    s.unwritten = new Map(Array.isArray(cached.unwritten) ? cached.unwritten : []);
    sidebar.update({ chats: chatRows(), teams: teamRows() });
  }
  // Needs you and the badge from the folder at once, for the account this window last signed in with
  if (cached && cached.me && !userOut()) needs.show(cached.me.id); else needs.render();
  // a first run has nothing cached: the sidebar says it's loading until each list's first answer
  sidebar.update({ signIn: null, account: null, channels: s.channels, chatsLoaded: !!cached, teamsLoaded: !!(cached && cached.teams && cached.teams.length) });
  showConnectionsLink().catch(log);
  startUp().catch(log);
  conversations.start();
  if (calendarShown()) calendarTab.start();
  current = { switchOff: () => { switchingOff = true; }, mentionPoller, teamsPoller, teamRows, pollers, refresh, dispose, g, api, get auth() { return auth; }, mentions, sidebar, mirror, conversations, log, state: s, addPoller, chatPoller, isFocused, onPollError, chatRows, needs, needsStore,
    // the calendar permission, for tests
    calendar: { now: calendarNow, allow: allowCalendar, shown: calendarShown },
    // the meeting reminders (note 313), for tests: the account's folder (null while none runs) and a tick now
    reminders: { dir: () => (reminders ? reminders.dir : null), tick: () => (reminders ? reminders.host.tick() : Promise.resolve()) },
    // time off (note 314), for tests
    timeOff: { check: () => timeOff.check(), news: timeOffNews } };
  return current;
}

function deactivate() { if (current) current.dispose(); current = null; }

/** Asked by a host that switches chirp off while the window stays open (Agentic Works), just before it does: chirp never says
 *  no, and the stop then closes its tabs, keeping the list of them to open again when it is switched on. */
async function confirmStop() {
  if (current) current.switchOff();
  return true;
}

// the side bar's view at a start (note 101): the view tells Agentic Works when it shows or hides
const { toldSideBar } = require('./sideBarTell');

module.exports = { activate, deactivate, confirmStop, CHAT_LIST_MS };
