'use strict';
// Entry point (design 530, "Polling", "Settings"): builds the pieces, wires the commands, settings and window focus
// to the poller, and registers the PRs view. deps ({ run, request, client, timers, now }) is for tests only.
const vscode = require('vscode');
const { createAccounts, defaultRun } = require('./accounts');
const { createClient } = require('./github');
const { createTracker } = require('./tracker');
const { createSync } = require('./sync');
const { createPoller, pickInterval, THROTTLE_NOTE, OFFLINE_NOTE, IDLE_MS } = require('./poller');
const { createHandoff } = require('./handoff');
const { hideText, holderFor } = require('./secretHide');
const { createMerger } = require('./merge');
const { createReviewers } = require('./reviewers');
const { createLocalOrigins } = require('./origins');
const { createMergeWatch } = require('./mergedElsewhere');
const { PanelProvider } = require('./panel');
const { createRepoView } = require('./repoView');
const { createWaiting } = require('./waiting');
const { offRules } = require('./switches');
const { carryOverSettings, settingKeys } = require('./settingsCarryOver');

let current = null;

// A merge moves its base: the repo's other PRs fall behind or into conflict. Poll again this soon after, then every
// 10 s for five minutes, so their rows change without waiting for the next round (Sean, 2026-12-22).
const AFTER_MERGE_MS = 1000;
const FRESH_MS = 8000;   // how long a fresh ask for the Connections page waits for a round: below the root's 10 s (note 110, call 47)
const STOPPED = 'The Pull Requests list.';
// the row's words are plain text on the Connections page (the panel's own notes keep theirs: accounts.js, sync.js)
const NO_GH = 'Sign in with gh auth login';

function activate(context, deps = {}) {
  const now = deps.now || Date.now;
  const out = vscode.window.createOutputChannel('kestrel');
  const cfg = () => vscode.workspace.getConfiguration('pullRequests');
  const log = (line) => { try { out.appendLine(line); } catch (_) { /* the channel is gone */ } };
  const describe = (e) => `${(e && e.message) || e}${e && e.stack ? ` (${String(e.stack).split('\n')[1] || ''})`.replace(' ()', '') : ''}`;
  // kestrel.* settings were renamed pullRequests.* (Agentic Works): the user's old values, once, at the scopes they were set at
  carryOverSettings(vscode, context.globalState, { from: 'kestrel', to: 'pullRequests', keys: settingKeys(require('../package.json'), 'pullRequests'), log })
    .catch((e) => log(`settings: carry-over failed: ${describe(e)}`));

  const accounts = createAccounts({ run: deps.run || defaultRun, allowed: () => cfg().get('accounts', []) });
  const client = deps.client || createClient(deps.request ? { request: deps.request } : {});
  const tracker = createTracker({ now });
  const stored = context.globalState ? context.globalState.get('kestrel.hidden', []) : [];
  tracker.setHidden(Array.isArray(stored) ? stored : []);
  tracker.onHiddenChange((urls, entries) => { if (context.globalState) context.globalState.update('kestrel.hidden', entries); });
  // kestrel.signedIn: true while gh has a login, for Agentic Works' walkthrough step; sent only when it changes
  let signedInKey;
  const setSignedIn = (v) => {
    if (signedInKey === v) return;
    signedInKey = v;
    Promise.resolve(vscode.commands.executeCommand('setContext', 'kestrel.signedIn', v)).catch(() => { /* an older VS Code */ });
  };
  const sync = createSync({
    accounts, client, tracker, now, onSignedIn: setSignedIn,
    onRound: ({ login, count, cost }) => log(`${new Date(now()).toISOString()} ${login}: ${count} PRs, cost ${cost}`),
  });

  // The connection's answer for Agentic Works' Connections page (note 110): when its state began, and when a round last ended,
  // good or bad. kestrel.connection is a number raised whenever the answer's JSON differs from the last raised.
  const conn = { state: 'unchecked', since: now(), asOf: null, raisedFor: '', number: 0, queued: false, waiters: [], pollNote: null };
  function connectionRow() {
    const st = sync.status();
    const accountRows = st.logins.map((login) => (st.expired.has(login)
      ? { login, via: 'gh', state: 'signedOut', reason: `${login}: gh login expired, run gh auth login` }
      : { login, via: 'gh', state: 'connected' }));
    const note = conn.pollNote;
    let state = 'unchecked', reason;
    if (st.noGh) { state = 'signedOut'; reason = NO_GH; }
    else if (note === OFFLINE_NOTE) { state = 'offline'; reason = note; }
    else if (note === THROTTLE_NOTE || (note && note.startsWith('GitHub rate limit'))) { state = 'throttled'; reason = note; }
    else if (conn.asOf !== null && accountRows.length) {
      if (accountRows.every((a) => a.state === 'signedOut')) { state = 'signedOut'; reason = accountRows[0].reason; } else state = 'connected';
    }
    if (state !== conn.state) { conn.state = state; conn.since = now(); }
    const row = { id: 'github', state };
    if (accountRows.length) { row.who = accountRows.map((a) => a.login).join(', '); row.accounts = accountRows; }
    if (reason) row.reason = reason;
    if (state !== 'connected' && state !== 'unchecked') row.stopped = STOPPED;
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
      return vscode.commands.executeCommand('setContext', 'kestrel.connection', ++conn.number);
    }).catch(() => { /* an older VS Code */ });
  }
  // A round ended, good or bad. The poller notes its failure just after run settles, so this waits one macrotask.
  const roundEnded = () => {
    conn.asOf = now();
    signalConnection();
    const waiting = conn.waiters.splice(0);
    for (const fn of waiting) fn();
  };
  // Needs you and Review requests in the Repos side bar (design 530, "Review requests"). What was cleared is read from
  // globalState each time, not kept here: another window's clears count too.
  const clearedKept = () => {
    const v = context.globalState ? context.globalState.get('kestrel.cleared', []) : [];
    return Array.isArray(v) ? v.filter((c) => c && typeof c.url === 'string' && typeof c.mark === 'string') : [];
  };
  const waiting = createWaiting({
    client, now, tokenFor: sync.tokenFor, rows: () => tracker.rows(), note: () => conn.pollNote,
    logins: () => { const st = sync.status(); return st.logins.filter((l) => !st.expired.has(l)); },
    off: () => offRules((key) => cfg().get(key)),   // each rule's switch (note 613)
    cleared: { get: clearedKept, set: (v) => { if (context.globalState) context.globalState.update('kestrel.cleared', v); } },
    // the Repos part asks again; it may be off, or not started yet
    onChange: () => { Promise.resolve(vscode.commands.executeCommand('gannet.waitingChanged')).catch(() => { /* no Repos part */ }); },
  });
  const runRound = async () => {
    try { await sync.run(); await waiting.run(); } finally { setImmediate(roundEnded); }
  };
  tracker.onChange(signalConnection);
  tracker.onChange(() => waiting.changed());

  const poller = createPoller({
    run: runRound,
    interval: () => pickInterval({ focused: vscode.window.state.focused, anyRunning: tracker.anyRunning(), fastUntil: sync.fastUntil(), now: now() }),
    timers: deps.timers,
    now,
    onNote: (text) => { conn.pollNote = text || null; try { tracker.setPollNote(text); } catch (e) { log(`note failed: ${describe(e)}`); } },
    onError: (e) => { try { log(`${new Date(now()).toISOString()} error: ${describe(e)}`); } catch (_) { /* never stall the poller */ } },
  });

  const handoff = createHandoff(vscode);
  // A PR's title in its chat's first sentence is hidden by the rules (note 721); the service is the Agents part's. This
  // part writes no copies, so the holder serves only the user's exceptions; a context without services hides with none.
  const secretUse = context.services ? context.services.use('secretValues') : undefined;
  if (secretUse) context.subscriptions.push(secretUse);
  const holder = holderFor(secretUse);
  const hide = (t) => hideText(t, { exceptions: holder.hiding().exceptions });
  let panel = null;
  // whether the root has the Connections page; the command set is handoff's cached one, cleared when extensions change
  const showConnectionsLink = () => handoff.has('agenticWorks.connections').then((has) => { panel.connections = has; panel.render(); });
  /** The answer to kestrel.connectionState: { fresh: true } runs a round first (up to 8 s); a plain ask answers from the last
   *  round, and kicks the poller (not waited for) when that is older than its poll. Never throws. */
  async function connectionState(opts) {
    try {
      if (opts && opts.fresh === true) {
        sync.relist();
        if (!poller.holding()) {   // a hold (GitHub throttling, offline, a rate limit) runs no round: answer from the last one
          let timer;
          const ended = new Promise((r) => { conn.waiters.push(r); });
          poller.kick();
          await Promise.race([ended, new Promise((r) => { timer = setTimeout(r, FRESH_MS); })]).finally(() => clearTimeout(timer));
        }
      } else if (conn.asOf === null || now() - conn.asOf > IDLE_MS) poller.kick();
    } catch (e) { log(describe(e)); }
    try { return { rows: [connectionRow()] }; } catch (e) { log(describe(e)); return { rows: [{ id: 'github', state: 'unchecked' }] }; }
  }
  const afterMerge = deps.timers ? deps.timers.set : (fn, ms) => { const t = setTimeout(fn, ms); if (t.unref) t.unref(); return t; };
  const merger = createMerger({
    vscode, client, tokenFor: sync.tokenFor, tracker, pollNow: () => poller.kick(),
    preferred: () => cfg().get('mergeMethod', 'squash'),
    onBusyChange: () => panel.render(),
    onMerged: (url) => {
      sync.unwatch(url);
      sync.fast();
      afterMerge(() => poller.kick(), AFTER_MERGE_MS);
      handoff.noteMerged(url).then((r) => { if (r) log(`${new Date(now()).toISOString()} noted merge of ${url} in perch: ${r.result}${r.error ? ' ' + r.error : ''}`); });
    },
    onUpdated: () => sync.fast(),
  });
  const reviewers = createReviewers({
    client, tokenFor: sync.tokenFor, tracker, sync, pollNow: () => poller.kick(), onBusyChange: () => panel.render(), now,
    // a repo's tab that shows the PR reads it again (note 520)
    onAsked: ({ repo, number }) => { Promise.resolve(vscode.commands.executeCommand('gannet.pullChanged', { repo, number })).catch(() => { /* no Repos part */ }); },
  });
  const mergeWatch = createMergeWatch({
    prByUrl: (token, url) => client.prByUrl(token, url), tokenFor: sync.tokenFor, noteMerged: handoff.noteMerged,
    log: (line) => log(`${new Date(now()).toISOString()} ${line}`),
  });
  tracker.onLeft((rows) => { mergeWatch.handle(rows); });
  const origins = createLocalOrigins({ find: handoff.findSession, onChange: () => panel.render() });
  panel = new PanelProvider({ vscode, extensionUri: context.extensionUri, tracker, handoff, merger, reviewers, origins, hide, services: context.services });
  const repoView = createRepoView({ client, tokenFor: sync.tokenFor, tracker, panel, handoff, origins, logins: () => sync.status().logins, now, hide });

  context.subscriptions.push(
    out,
    panel,
    vscode.window.registerWebviewViewProvider('kestrel.prs', panel),
    // for the Connections page in Agentic Works: one row, never throwing; { fresh: true } runs a round first
    vscode.commands.registerCommand('kestrel.connectionState', (opts) => connectionState(opts)),
    vscode.extensions.onDidChange(() => { showConnectionsLink().catch((e) => log(describe(e))); }),
    vscode.commands.registerCommand('kestrel.refresh', () => { sync.relist(); sync.fast(); waiting.again(); poller.kick(); }),
    vscode.commands.registerCommand('kestrel.watch', (url) => { if (sync.watch(url)) poller.kick(); }),
    // A repo's tab asks these (note 520): internal, as perch.insertText is, so not in package.json.
    vscode.commands.registerCommand('kestrel.repoPulls', (spec) => repoView.repoPulls(spec)),
    vscode.commands.registerCommand('kestrel.repoBases', (spec) => repoView.repoBases(spec)),
    vscode.commands.registerCommand('kestrel.pullPage', (spec) => repoView.pullPage(spec)),
    vscode.commands.registerCommand('kestrel.pullAct', (spec) => repoView.pullAct(spec)),
    // The Repos side bar asks these two (design 530, "Review requests"), internal too.
    vscode.commands.registerCommand('kestrel.waiting', () => waiting.view()),
    vscode.commands.registerCommand('kestrel.clearWaiting', (spec) => !!spec && waiting.clear(spec.url, spec.mark)),
    vscode.commands.registerCommand('kestrel.openPullChat', (spec) => repoView.openPullChat(spec)),
    vscode.workspace.onDidChangeConfiguration((e) => {
      if (e.affectsConfiguration('pullRequests.accounts')) { sync.relist(); poller.kick(); }
      if (e.affectsConfiguration('pullRequests.needsYou')) waiting.changed();
    }),
    vscode.window.onDidChangeWindowState((s) => { if (s.focused) poller.kick(); }),
    { dispose: () => poller.stop() },
  );

  showConnectionsLink().catch((e) => log(describe(e)));
  poller.start();
  current = { tracker, sync, poller, panel, merger, setSignedIn, waiting };
  return current;
}

function deactivate() {
  if (current) { current.poller.stop(); current.setSignedIn(false); current = null; }
}

module.exports = { activate, deactivate, AFTER_MERGE_MS };
