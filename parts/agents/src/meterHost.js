'use strict';
// The editor-facing half of the meter: polling, caching, each sign-in folder's own reading (note 230), the cost of the
// machine's conversations for a tab on an API key or Bedrock, Codex's reading and its Bedrock settings, the OpenAI key's
// move out of secret storage, and Claude's sign-in. The gauge itself is the footer of each tab; perch puts nothing in the
// status bar.
// Merged from AI Meter. The logic it drives lives in ./meter and has no VS Code dependency.
const vscode = require('vscode');
const fs = require('fs');
const path = require('path');
const { createMeter, summarize } = require('./meter');
const CodexBedrock = require('./codexBedrock');
const { readCodexUsage } = require('./codexMeter');
const { sdkClaude, onPath, terminalRun } = require('./binaries');
const { readSecretFile, anthropicKeyFile } = require('./claudeConnections');
const { isDefaultFolder, writeAtomic } = require('./profileFolder');
const { cloudSwitches, HEADERS_VAR, SIGN_IN_CLEARS } = require('./gateway');
const { SIGN_IN_REMOVES } = require('./profileLaunch');
const Share = require('./usageShare');
const SignInBrowser = require('./signInBrowser');
const SignInProgram = require('./signInProgram');
const SignInCode = require('./signInCode');
const { codeBox } = require('./codeBox');

const CACHE_KEY = 'perch.meter.limits';    // where ~/.claude's reading was kept before it was shared (usageShare): read once
const CODEX_SECRET = 'perch.codex.apiKey';   // where an earlier build kept the OpenAI key, in VS Code's secret storage (moveCodexKey)
const POLL_RETRY_MS = Share.RETRY_MS;  // fast retry until the first successful fetch, by any window
const LOGIN_WAIT_MS = 15 * 60000;      // how long a login is waited for
// what a sign-in sets. Bedrock and Vertex, off: a claude on either does not sign in to a claude.ai login (R83). A sign-out
// has every cloud off (logoutRun). The machine's own request headers, blanked: as it ends, a sign-in asks Anthropic what the
// account may use, and would send them along (tried with 2.1.321), a gateway's key among them
const SIGN_IN_SETS = { CLAUDE_CODE_USE_BEDROCK: '0', CLAUDE_CODE_USE_VERTEX: '0', [HEADERS_VAR]: '' };
/** A sign-in for `email` that opens as before (note 230, "Where a sign-in opens"): the account to sign in as, and what to do if another is there. */
const asBefore = (email) => `Perch: sign in as ${email}. If claude.ai in your browser is signed in as another account, log out there first, or open the link the terminal shows in a private window.`;
/** Where a sign-in in its terminal waits, and how its person is done with it, as a sentence names them (signInPlace). */
const IN_TERMINAL = { where: 'in the Claude login terminal', finish: 'Finish it or close it' };
/** What a place that asks for a code says of one (watchCode): not whole, or not taken, with no word of Claude Code's own on why. */
const NOT_WHOLE = 'That isn\'t the whole code. Copy all of it, the # in the middle included, and paste it again.';
const NOT_TAKEN = 'That code wasn\'t taken. Copy all of it from the page again, and paste it here.';
const unref = (t) => { if (t && typeof t.unref === 'function') t.unref(); return t; };
/** A Claude Code folder as a sign-in is kept by: '' for ~/.claude (no CLAUDE_CONFIG_DIR), else its full path. */
const folderKey = (claudeDir) => (!claudeDir || isDefaultFolder(claudeDir) ? '' : path.resolve(claudeDir));
/**
 * Where a sign-in or a sign-out in `claudeDir` looks for Anthropic Console accounts, as its settings say it. Claude Code
 * keeps the one its /login saves in ~/.config/anthropic, whatever CLAUDE_CONFIG_DIR says: a sign-in takes it away, and a
 * sign-out ends it at Anthropic too (tried with 2.1.321), so a `claude` in a terminal that runs on it would be signed out.
 * So for a folder of its own it is that folder, where there is none. ~/.claude's sign-in is that `claude`'s own.
 */
const consoleAccountsIn = (claudeDir) => (folderKey(claudeDir) ? { ANTHROPIC_CONFIG_DIR: claudeDir } : {});
/**
 * A sign-in's `--settings`, which rank above the user's settings files: env.CLAUDE_CODE_USE_BEDROCK=1 in
 * ~/.claude/settings.json is applied over the process's environment, and so would a Vertex switch or a header there be.
 * Where it looks for Console accounts is said here alone: macOS cuts a typed line at 1,024 bytes until the shell reads it.
 */
const signInSettings = (claudeDir) => JSON.stringify({ env: Object.assign({}, SIGN_IN_SETS, consoleAccountsIn(claudeDir)) });
/**
 * What a sign-in's terminal changes in the environment it inherits (login: its typed line and the terminal's own, both
 * from these values), and a sign-out's run, which changes more (logoutRun); null takes a name out, '' would set it. What
 * a sign-in's process runs without (SIGN_IN_REMOVES, R34) taken out; CLAUDE_CONFIG_DIR as the profile's process gets it,
 * to the letter, as on macOS the login's Keychain item is named from that string: a folder of its own as given, and for
 * ~/.claude this process's own, as that profile's process inherits it, else taken out (R79; R39, open, decides both
 * alike); Bedrock and Vertex off, and no request headers of the machine's own (SIGN_IN_SETS).
 */
function signInEnv(claudeDir) {
  const env = {};
  for (const k of SIGN_IN_REMOVES) env[k] = null;
  const inherited = process.env.CLAUDE_CONFIG_DIR;
  env.CLAUDE_CONFIG_DIR = folderKey(claudeDir) ? claudeDir : typeof inherited === 'string' ? inherited : null;
  return Object.assign(env, SIGN_IN_SETS);
}
/** What tells a login from the next: when its access token runs out. Undefined when that isn't known, or none is there. */
const loginMark = (meter) => (meter.readCredentials() || {}).expiresAt;
/** Why a sign-in has no new reading: a login refused stays refused, whatever failed since, until another is there (usageShare). */
const errorOf = (r) => (r.error && r.refused && !(r.mark && r.mark !== r.refused) ? 'token-expired' : r.error || null);
/** A reading as the file shares it, taken into a window's own (the window's, or a folder's): what it shows and waits by. */
function adopt(r, s) {
  if (s.limits) {
    const fetchedAt = s.fetchedAt || null;
    // the file has the last ask's time: one later than the reading is of an ask since, under way or failed
    if (s.askedAt && s.askedAt <= fetchedAt) r.askedAt = s.askedAt; else if (r.fetchedAt !== fetchedAt) r.askedAt = null;
    r.limits = s.limits; r.fetchedAt = fetchedAt;
  }
  if ('error' in s) r.error = s.error || null;
  if ((s.refused || null) !== r.refused) { r.refused = s.refused || null; r.mark = null; }   // refused, until a look at the login says it is another (askShared)
  r.backoffUntil = s.backoffUntil || 0; r.backoffMs = s.backoffMs || 0;
  // each answer's time once: this window's own is by its own clock (askShared), and the file read again leaves it so
  if (s.answeredAt && s.answeredAt !== r.answeredAt) { r.answeredAt = s.answeredAt; r.polledAt = s.answeredAt; }
}

class MeterHost {
  /**
   * @param {(claude: object, why: 'poll'|'config'|'codex', codex: object) => void} onChange
   * @param {{ program?: () => { path: string, from: string }, now?: () => number, trace?: (line: string) => void }} [o]  the claude program the tabs run, as resolveProgram gives it; the clock; the output's line
   */
  constructor(context, onChange, { program, now, trace } = {}) {
    this.context = context;
    this.onChange = onChange || (() => {});
    this.trace = trace || (() => {});
    this.meter = createMeter();
    this.limits = null;
    this.fetchedAt = null;             // when the reading came in, and when it was asked for (null: not known)
    this.askedAt = null;
    this.now = now || Date.now;
    // when the last poll that asked (the usage endpoint, by any window, or the transcripts) ended, good or bad; null
    // before any. And the last answer taken in from the file every window shares, by the time it has there (adopt)
    this.polledAt = null;
    this.answeredAt = null;
    this.cost = null;
    this.error = null;
    this.refused = null;               // the login the usage endpoint refused, and the one there when last looked at (loginMark, errorOf)
    this.mark = null;
    this.mode = 'subscription';
    this.backoffUntil = 0;             // no request to the usage endpoint before this time
    this.backoffMs = 0;
    this.asking = null;                // the window's request to the usage endpoint, while it is out
    this.pollTimer = null; this.retryTimer = null; this.credWatcher = null; this.credDebounce = null;
    this.claudeProgram = program || (() => ({ path: '', from: 'none' }));
    this.signIn = null;                // the login running, in a terminal or waiting for its code, while it is waited for
    // while a login asks where its page opens, before its terminal is there: { dir, ended }; one that ends with a code,
    // before its page is there: its place and its run too (codeSignIn)
    this.signInOpening = null;
    this.signInsEnded = new Map();     // how each folder's last sign-in ended, by folderKey: { why, said } (endedWhy, endedText)
    // told (dir, where) as a steered sign-in's page opens, and (dir, '') as the sign-in ends; dir as folderKey keys it
    this.onSignInOpened = null;
    this.loginPollMs = 2000;
    this.pagePollMs = 250;             // how often a steered sign-in looks for the page Claude Code hands over (note 230)
    this.pageWaitMs = 15000;           // with none by then, its account is named as for a sign-in that opens as before
    this.codeLandMs = 10000;           // a sign-in with a code that ended well: how long its login is still looked for
    this.codeEndMs = 5000;             // its login there while Claude Code runs on: how long it has to end by itself
    // the sign-in folders the tabs are on, as their processes are given them (follow), and each folder's reading, by that
    // string: its meter, what the usage endpoint last said with its login, and its own backoff (readingOf)
    this.followed = new Set();
    this.readings = new Map();
    // the cost of the machine's Claude conversations, for a tab on an API key or Bedrock (follow, costState): whether a tab
    // wants it, and when it was last counted (this.cost holds it, the window's own reading while it counts cost)
    this.costWanted = false;
    this.costAt = null;
    this.costError = null;
    this.disposed = false;
    this.disposables = [];
    // every window's readings, one file a sign-in (usageShare): ~/.claude's taken in now, from the cache an earlier build
    // kept in VS Code's storage when the file has none yet
    this.shareDir = Share.usageDir();
    this.shareWatcher = null; this.shareDebounce = null;
    this.limits = null;
    const home = Share.read(this.shareFile(''));
    const cached = context.globalState.get(CACHE_KEY);
    if (!home.limits && Array.isArray(cached)) {
      const moved = Object.assign({}, home, { folder: '', limits: cached, fetchedAt: context.globalState.get(CACHE_KEY + '.at') || null });
      try { if (!Share.read(this.shareFile('')).limits) Share.write(this.shareFile(''), moved); } catch (_) { /* not writable: shown from memory */ }
      adopt(this, moved);
    } else adopt(this, home);
    if (cached !== undefined && Share.read(this.shareFile('')).limits) {   // let go once it is in the file
      context.globalState.update(CACHE_KEY, undefined); context.globalState.update(CACHE_KEY + '.at', undefined); }
  }

  /** A sign-in's file, by the folder its process is given ('' or none: ~/.claude). */
  shareFile(folder) { return Share.fileFor(this.shareDir, folderKey(folder)); }
  /**
   * Ask the usage endpoint for a sign-in's reading `r` (the window's, or a folder's), shared with every window: the file's
   * reading taken in first; asked only when it is due (Share.due: never inside a refusal's wait; forced, else when the last
   * ask by any window is an interval old) and no other window is asking. The answer goes to the file, and from it to `r`.
   * Returns the ask, which never rejects; null when none is made.
   */
  askShared(r, folder, { force = false, since, tries = 35 } = {}) {
    if (r.asking) return r.asking;
    // a folder that cannot be written (r.unshared, found at the first claim): the window's own reading and wait, as before
    const file = this.shareFile(folder), now = Date.now(), shared = r.unshared ? this.sharedOf(r) : Share.read(file);
    if (since === undefined) since = now;
    if (!r.unshared) adopt(r, shared);
    if (r.refused) r.mark = loginMark(r.meter);   // whether it is there still, also where nothing may be asked yet
    // forced: unless an ask begun at or after `since` (the Refresh, the login written), by any window, has answered it
    force = force && !(shared.askedAt >= since && shared.answeredAt >= shared.askedAt);
    if (!Share.due(shared, { now, every: this.num('pollMinutes', 5) * 60000, force })) return null;
    const held = Share.claim(file, { now });
    if (!held) {
      // another window is asking. A forced ask (a Sign In, Refresh) may need the login just written: once it is done, again
      if (force && tries > 0 && !this.disposed) unref(setTimeout(() => { if (this.disposed) return; const again = this.askShared(r, folder, { force, since, tries: tries - 1 }); if (again) again.then(() => this.emit('poll')); }, 1000));
      return null;
    }
    r.unshared = !!held.unshared;   // each claim says it afresh: a passing hiccup does not keep the window out for good
    const put = (s) => { try { Share.write(file, Object.assign(s, { folder: folderKey(folder) })); } catch (_) { /* not writable: this window's alone */ } };
    put(Object.assign(Share.read(file), { askedAt: now }));
    const login = loginMark(r.meter);
    const asking = r.asking = r.meter.fetchUsage().then((answer) => {
      const s = Share.answered(held.unshared ? Object.assign(this.sharedOf(r), { askedAt: now }) : Share.read(file), Object.assign({ login }, answer || { limits: null, error: 'bad-response' }), Date.now());
      put(s); adopt(r, s);
      r.polledAt = this.now();
    }, () => { /* left as it was */ }).finally(() => { held.release(); if (r.asking === asking) r.asking = null; });
    return asking;
  }
  /** A window's own reading as the file would hold it, for a folder that cannot be written. */
  sharedOf(r) { return { limits: r.limits, fetchedAt: r.fetchedAt, error: r.error, refused: r.refused, backoffMs: r.backoffMs, backoffUntil: r.backoffUntil }; }
  /** Another window wrote a reading: take in the readings this window shows, and tell the pages (debounced). */
  shareChanged() {
    clearTimeout(this.shareDebounce);
    this.shareDebounce = unref(setTimeout(() => {
      if (this.disposed) return;
      if (this.mode !== 'cost' && !this.asking && !this.unshared) adopt(this, Share.read(this.shareFile('')));
      for (const [f, r] of this.readings) if (!r.asking && !r.unshared) adopt(r, Share.read(this.shareFile(f)));
      this.emit('poll');
    }, 100));
  }

  cfg(key) { return vscode.workspace.getConfiguration('agents').get('meter.' + key); }
  num(key, fallback) { const v = Number(this.cfg(key)); return Number.isFinite(v) && v > 0 ? v : fallback; }

  resolveMode() {
    const m = this.cfg('mode') || 'auto';
    if (m === 'auto') return this.meter.bedrockConfigured() ? 'cost' : 'subscription';
    return m === 'cost' ? 'cost' : 'subscription';
  }
  backend() { return this.meter.bedrockConfigured() ? 'api' : 'subscription'; }
  /** Minutes the prompt cache stays warm, for a tab on the given backend (or the backend a new tab would get); `extra`
   * is what the tab's process is given beyond this one's environment, such as a gateway file's variables. */
  cacheMinutes(backend, extra) { try { return this.meter.promptCacheMinutes(backend || this.backend(), extra); } catch (_) { return 60; } }

  /** How a Claude reading is drawn, as the settings say. */
  shown() { return { display: this.cfg('display') || 'remaining', showModelWeekly: this.cfg('showModelWeekly') !== false, warnBelow: this.num('warnBelow', 25), errorBelow: this.num('errorBelow', 10) }; }

  state() {
    const api = this.meter.bedrockConfigured();
    return summarize(
      { mode: this.mode, backend: api ? 'api' : 'subscription', apiCredentials: api ? this.meter.awsCredentialsPresent() : true, limits: this.limits, cost: this.cost, error: this.mode === 'cost' ? this.error : errorOf(this), fetchedAt: this.fetchedAt, retryAt: this.backoffUntil || null },
      this.shown());
  }

  /**
   * A sign-in's reading, for the folder its process is given (none: ~/.claude): ~/.claude's is the window's own, unless
   * the window counts cost, which asks no usage; a folder's is its own (none until it is first asked).
   * @returns {{ limits: object[]|null, error: string|null, fetchedAt: number|null, askedAt: number|null,
   *   polledAt: number|null, retryAt: number|null }}
   */
  usageOf(folder) {
    const r = this.ownReading(folder) ? this.readings.get(folder) || {} : this;
    return { limits: r.limits || null, error: errorOf(r), fetchedAt: r.fetchedAt || null, askedAt: r.askedAt || null, polledAt: r.polledAt || null, retryAt: r.backoffUntil || null };
  }
  /** A sign-in's reading (usageOf) as the footer draws it: its subscription's limits, or why there are none. */
  usageState(folder) {
    const u = this.usageOf(folder);
    return summarize({ mode: 'subscription', backend: 'subscription', apiCredentials: true, limits: u.limits, error: u.error, fetchedAt: u.fetchedAt, retryAt: u.retryAt }, this.shown());
  }
  /** Whether a folder's reading is its own, asked by its own meter: a folder of its own; ~/.claude while the window counts cost. */
  ownReading(folder) { return !!folderKey(folder) || this.mode === 'cost'; }
  /** A folder's reading, as the file every window shares has it when first wanted; its meter reads that folder's login (~/.claude's: the window's meter). */
  readingOf(folder) {
    let r = this.readings.get(folder);
    if (!r) { this.readings.set(folder, r = { meter: folderKey(folder) ? createMeter({ claudeDir: folder }) : this.meter, limits: null, error: null, refused: null, mark: null, fetchedAt: null, askedAt: null, polledAt: null, answeredAt: null, backoffUntil: 0, backoffMs: 0, asking: null }); adopt(r, Share.read(this.shareFile(folder))); }
    return r;
  }
  /**
   * The sign-in folders the tabs are on now, as their processes are given them: those whose readings are their own
   * (ownReading) are asked at each poll, as every window shares them (askShared). One newly followed shows the shared
   * reading at once, and is asked now when that is due; the pages are told. `cost`: a Claude tab is on an API key or Bedrock, so the cost of the machine's conversations is
   * counted at each poll; wanted anew, it is counted at once unless counted within the poll interval, and the pages are
   * told. While the window counts cost, its own reading is that cost.
   */
  follow(folders, { cost = false } = {}) {
    if (this.disposed) return;
    const was = this.followed, every = this.num('pollMinutes', 5) * 60000;
    this.followed = new Set(folders);
    const fresh = this.ownFolders().filter((f) => !was.has(f));
    const asks = fresh.map((f) => this.askFolder(f)).filter(Boolean);
    if (asks.length) Promise.all(asks).then(() => this.emit('poll'));
    else if (fresh.length) Promise.resolve().then(() => this.emit('poll'));
    const count = !!cost && !this.costWanted && this.mode !== 'cost' && (this.costAt === null || Date.now() - this.costAt >= every);
    this.costWanted = !!cost;
    if (count) Promise.resolve().then(() => { if (this.disposed || !this.costWanted) return; this.countCost(); this.emit('poll'); });
  }
  /** Count the cost of the machine's Claude conversations, from its transcripts, for the tabs that want it (costState). */
  countCost() {
    try { this.cost = this.meter.computeCostStats(); this.costAt = Date.now(); this.costError = null; } catch (_) { this.costError = 'cost-scan'; }
  }
  /**
   * The cost of the machine's Claude conversations, estimated from its transcripts at list prices, as the footer draws it
   * under a tab on an API key or Bedrock (note 230): the window's own reading while it counts cost, else the count made
   * for those tabs; "no data yet" before either.
   */
  costState() {
    const own = this.mode === 'cost';
    return summarize({ mode: 'cost', backend: 'api', apiCredentials: true, cost: this.cost, error: own ? this.error : this.costError, fetchedAt: own ? this.fetchedAt : this.costAt }, this.shown());
  }
  ownFolders() { return [...this.followed].filter((f) => this.ownReading(f)); }
  /**
   * Ask the usage endpoint with a folder's own login, shared with every window (askShared): when due, or `force`d.
   * Returns the ask, which never rejects; null when none is made.
   */
  askFolder(folder, { force = false, since } = {}) { return this.askShared(this.readingOf(folder), folder, { force, since }); }
  /**
   * A Claude turn has ended on a tab on `folder`'s login. It asks nothing: every window's poll asks each sign-in once an
   * interval, which is fresh enough (Sean, 2026-12-07), and an ask at each turn's end, in every window, is what the
   * endpoint refused.
   */
  turnEnded() {}
  /**
   * The login in `folder` (none given: ~/.claude) has changed: one landed (watchSignIn), or one refused was signed out
   * (judgeLanded). Its reading is asked at once, however fresh the shared one, as it was the old login's, and whether or
   * not a tab is on it: its row on the Connections page goes by it too (signInState). One out already was asked with the
   * login before, so this one follows it, rather than being joined to it. Not inside a refusal's wait; the pages are told
   * when it comes, or at once when none is asked for: the login refused is there no more. On Linux ~/.claude's file tells
   * of its login too (start), so an ask begun since it was written will do; on macOS, where the login is in the Keychain,
   * nothing else does.
   */
  loginChanged(folder) {
    if (this.disposed) return;
    const own = this.ownReading(folder), dir = own ? folder || this.meter.claudeDir : '', r = own ? this.readingOf(dir) : this;
    const ask = () => {
      const asked = this.askShared(r, dir, { force: true, since: folderKey(folder) ? undefined : this.loginWritten() });
      if (asked) asked.then(() => this.emit('poll')); else this.emit('poll');
    };
    if (r.asking) r.asking.then(ask); else ask();
  }
  /**
   * Whether `folder` (none given: ~/.claude) has a login since its footer said Log In, other than the one refused: made in
   * a terminal, say, which nothing tells of on macOS, nor in a folder of its own. Its reading is then to be asked for
   * (loginChanged), rather than a second sign-in opened.
   */
  signedInSince(folder) {
    if (this.usageState(folder).action !== 'login') return false;
    const r = this.ownReading(folder) ? this.readings.get(folder) : this, c = this.credentialsOf(folder);
    return !!c && (errorOf(r) !== 'token-expired' || (!!r.refused && c.expiresAt !== r.refused));
  }
  /**
   * When ~/.claude's login was last written, as its file says: an ask begun after that has it. Undefined with no login in
   * the file, whose date then says nothing of one: on macOS it may hold the tools' sign-ins alone.
   */
  loginWritten() {
    const file = path.join(this.meter.claudeDir, '.credentials.json');
    try { return JSON.parse(fs.readFileSync(file, 'utf8')).claudeAiOauth ? fs.statSync(file).mtimeMs : undefined; } catch (_) { return undefined; }
  }

  /**
   * ChatGPT plan usage, as Codex last recorded it on this machine: the machine's ChatGPT login's, which the footer shows
   * under a tab on that login only (note 230). A file read: no request is made.
   */
  codexState() {
    let u;
    try { u = readCodexUsage(); } catch (_) { u = { limits: null, error: 'codex-scan' }; }
    const s = summarize({ mode: 'subscription', backend: 'subscription', limits: u.limits, error: u.error, fetchedAt: u.at },
      { vendor: 'Codex', display: this.cfg('display') || 'remaining', warnBelow: this.num('warnBelow', 25), errorBelow: this.num('errorBelow', 10) });
    s.plan = u.plan || ''; s.reached = u.reached || null; s.credits = u.credits || null;
    s.asOf = true;                     // the reading is as old as the last Codex turn, not as the last poll
    s.backend = 'chatgpt'; s.backendLabel = 'ChatGPT';
    return s;
  }
  refreshCodex() { this.emit('codex'); }

  /** How Codex reaches Bedrock: perch's settings, else the AWS region and profile of the environment and of Claude Code's settings. */
  codexBedrock() { return CodexBedrock.bedrockSettings({ cfg: (k) => vscode.workspace.getConfiguration('agents').get(k), env: process.env, claudeEnv: this.meter.settingsEnv ? this.meter.settingsEnv() : {} }); }

  /**
   * The OpenAI key an earlier build kept in VS Code's secret storage, moved into `file` (the OpenAI key's file, a path),
   * where every install on the machine finds it, as the Anthropic key is kept (note 230). The file is written only when
   * it is missing or empty (atomically, mode 600). A missing one is made new, never replacing one another install has
   * made since it was looked for, which is then read as found there (R28); an empty one is replaced. The secret is
   * deleted only once the file holds the key; a file holding another key (another install's) is left as it is, and so is
   * the secret. Never throws; the key is never returned.
   * @param {string} file  the file, a path
   * @param {string} [name]  the file as the reason names it (`~/…`)
   * @returns {Promise<{ moved: boolean, kept?: string, unreadable?: string }>}  moved: the secret is gone; kept: why it
   *   stays, in a phrase; unreadable: why secret storage could not be read, so whether it holds a key is not known
   */
  async moveCodexKey(file, name = file) {
    const secrets = this.context.secrets;
    if (!secrets || !secrets.get) return { moved: false };
    const why = (e) => String((e && (e.code || e.message)) || e);
    const kept = (what, e) => ({ moved: false, kept: `${what}: ${why(e)}` });
    let key;
    try { key = String((await secrets.get(CODEX_SECRET)) || '').trim(); } catch (e) { return { moved: false, unreadable: why(e) }; }
    if (!key) return { moved: false };
    // the key the file holds: '' for an empty file, null for none
    const read = () => { try { return fs.readFileSync(file, 'utf8').trim(); } catch (e) { if (e && e.code === 'ENOENT') return null; throw e; } };
    let held;
    try { held = read(); } catch (e) { return kept(`${name} could not be read`, e); }
    if (held === null) {
      try { writeAtomic(file, key + '\n', { replace: false }); held = key; }
      catch (e) {
        if (!e || e.code !== 'EEXIST') return kept(`${name} could not be written`, e);
        try { held = read(); } catch (e2) { return kept(`${name} could not be read`, e2); }   // made since: as found there
        if (held === null) return kept(`${name} could not be written`, e);
      }
    }
    if (held && held !== key) return { moved: false, kept: `${name} holds another key` };
    if (!held) { try { writeAtomic(file, key + '\n'); } catch (e) { return kept(`${name} could not be written`, e); } }   // there, but empty
    try { await secrets.delete(CODEX_SECRET); } catch (e) { return kept('secret storage could not be written', e); }
    return { moved: true };
  }

  emit(why) { if (this.disposed) return; const s = this.state(); try { this.onChange(s, why, this.codexState()); } catch (_) { /* a listener must not break polling */ } }

  start() {
    this.mode = this.resolveMode();
    this.emit('poll');                 // the shared reading first, so the gauge is there immediately after a reload
    this.poll(undefined, { force: false });   // a window opening asks only when no other has lately
    this.schedule();
    // another window's reading, as it writes it
    try {
      fs.mkdirSync(this.shareDir, { recursive: true, mode: 0o700 });
      this.shareWatcher = unref(fs.watch(this.shareDir, (_event, filename) => { if (!filename || /\.json$/.test(filename)) this.shareChanged(); }));
      // the folder deleted, say: no more news from other windows, but each ask still reads the file
      this.shareWatcher.on('error', () => { try { this.shareWatcher.close(); } catch (_) { /* closed */ } this.shareWatcher = null; });
    } catch (_) { /* not there, or fs.watch unsupported: each poll reads the file */ }
    // Re-poll as soon as the credentials file changes, so a logout/login cycle recovers at once.
    try {
      this.credWatcher = unref(fs.watch(this.meter.claudeDir, (_event, filename) => {
        if (filename && filename !== '.credentials.json') return;
        clearTimeout(this.credDebounce);
        // login writes the file more than once. The window's reading alone: a change here says nothing of another folder's login
        // every window sees the change: an ask begun after it, by any of them, has the new login
        this.credDebounce = unref(setTimeout(() => {
          let since; try { since = fs.statSync(path.join(this.meter.claudeDir, '.credentials.json')).mtimeMs; } catch (_) { since = undefined; }
          this.poll(undefined, { folders: false, force: true, since });
        }, 1000));
      }));
      this.credWatcher.on('error', () => { try { this.credWatcher.close(); } catch (_) { /* closed */ } this.credWatcher = null; });
    } catch (_) { /* ~/.claude missing, or fs.watch unsupported: polling still covers it */ }
    this.disposables.push(
      vscode.workspace.onDidChangeConfiguration((e) => { if (!e.affectsConfiguration('agents.meter')) return; this.schedule(); this.poll('config', { force: e.affectsConfiguration('agents.meter.mode') }); }),
    );
  }

  schedule() { clearInterval(this.pollTimer); this.pollTimer = unref(setInterval(() => this.poll(undefined, { force: false }), this.num('pollMinutes', 5) * 60000)); }

  /**
   * Read again: the window's reading, each followed sign-in folder's (follow), each with its own backoff, and the cost
   * when a tab wants it. The pages are told the window's as it comes, not held for a folder's, and the folders' once they
   * have all come. `folders` false: the window's alone (its fast retry; a change in ~/.claude; a folder's waits for the
   * next poll or its sign-in). `force` (Refresh, the default): asked whatever another window asked lately, though never
   * inside a refusal's wait, and not when an ask begun at or after `since` (default: now) has answered; false (the
   * timer, a window opening): only what is due (askShared).
   */
  async poll(why, { folders = true, force = true, since } = {}) {
    this.mode = this.resolveMode();
    const asks = folders ? this.ownFolders().map((f) => this.askFolder(f, { force, since })).filter(Boolean) : [];
    // the cost, for the tabs on an API key or Bedrock: the window's own reading while it counts cost (pollWindow)
    if (folders && this.costWanted && this.mode !== 'cost') this.countCost();
    await this.pollWindow({ force, since });
    this.emit(why || 'poll');
    if (!asks.length) return;
    await Promise.all(asks);
    this.emit(why || 'poll');
  }

  /** The window's reading: the cost of the transcripts, or the usage endpoint asked with ~/.claude's login, shared. */
  async pollWindow({ force = true, since } = {}) {
    if (this.mode === 'cost') {
      try { this.cost = this.meter.computeCostStats(); this.fetchedAt = Date.now(); this.error = null; } catch (_) { this.error = 'cost-scan'; }
      this.polledAt = this.now();
      if (this.retryTimer) { clearInterval(this.retryTimer); this.retryTimer = null; }
      return;
    }
    const asked = this.askShared(this, '', { force, since });
    if (asked) await asked;
    const stopRetry = () => { if (this.retryTimer) { clearInterval(this.retryTimer); this.retryTimer = null; } };
    if (this.limits && !this.error) stopRetry();
    else if (this.error === 'rate-limited' || Date.now() < this.backoffUntil) {
      // never fast-retry: the endpoint has said to slow down, to every window
      stopRetry();
    } else if (!this.limits && !this.retryTimer) {
      // Nothing cached yet: retry fast until the first success. Credential errors are included; they are cheap
      // (no request is made) and this covers a login that rewrites the credentials file moments after startup.
      this.retryTimer = unref(setInterval(() => this.poll(undefined, { folders: false, force: false }), POLL_RETRY_MS));
    }
  }

  /**
   * Whether a Claude session started now would have something to authenticate with, on the backend it would get: the
   * window's, or the one given. 'apiKey': the Anthropic API key Connect Claude keeps (~/.config/agentic-works/anthropic-key).
   * 'api', API / Bedrock: AWS credentials only. With none given, on the subscription: an exported key, else the login.
   */
  canRun(backend) {
    if (backend === 'apiKey') return !!readSecretFile(anthropicKeyFile());
    if ((backend || this.backend()) === 'api') return this.meter.awsCredentialsPresent();
    return !!(process.env.ANTHROPIC_API_KEY || this.meter.readCredentials());
  }

  /**
   * The login in a Claude Code folder, or null: ~/.claude's (none given) as the window's meter reads it, another
   * folder's as its own meter does, from its .credentials.json, else on macOS its own Keychain item (a reading kept a few
   * seconds: meter.js). Read to tell whether one is there, and to ask the usage endpoint; never shown or passed on.
   */
  credentialsOf(claudeDir) { return (folderKey(claudeDir) ? this.readingOf(claudeDir).meter : this.meter).readCredentials(); }

  /** Whether the sign-in waiting now is the one of `claudeDir` (none given: ~/.claude). */
  signingIn(claudeDir) { return !!this.signIn && this.signIn.dir === folderKey(claudeDir); }

  /**
   * Whether a sign-in waits, in its terminal, or is still asking where its page opens (login): one at a time, so another
   * is told one waits.
   */
  busy() { return !!this.signIn || !!this.signInOpening; }
  /** Where the sign-in there is now waits, or will, and how its person is done with it: `{ where, finish }`, for a sentence. */
  signInPlace() { return this.signIn || (this.signInOpening && this.signInOpening.place) || IN_TERMINAL; }
  /** The sign-in that waits, brought back: its terminal, or where its code is asked for. */
  showSignIn() { if (this.signIn) this.signIn.show(); }
  /** What a panel says when its `button` finds another sign-in waiting. */
  otherWaiting(button) { const { where, finish } = this.signInPlace(); return `Another sign-in is waiting, ${where}. ${finish}, then press ${button} again.`; }
  /** A Sign In while another waits: that one brought back, and said so, unless `quiet`. */
  alreadyWaiting({ quiet = false } = {}) {
    this.showSignIn();
    if (!quiet) vscode.window.showInformationMessage(`Perch: a Claude login is already waiting for you, ${this.signInPlace().where}.`);
  }

  /**
   * Why the last sign-in in `claudeDir` (none given: ~/.claude) ended: 'closed' when the company's sign-in window was
   * closed (runSignInProgram), 'cancelled' when its person closed the box that asked for its code, or pressed Cancel
   * there, 'unfinished' when one with a code was over by itself, with no login and nothing said of it (both watchCode),
   * else '' (a login, a code refused, its terminal closed, a terminal's wait run out, Remove). '' too while one waits
   * there, and before any.
   */
  endedWhy(claudeDir) { return (this.signInsEnded.get(folderKey(claudeDir)) || {}).why || ''; }
  /** What Claude Code said, for the user, as that sign-in ended badly: why it refused a code, say (watchCode). '' for one in a terminal, which shows it. */
  endedText(claudeDir) { return (this.signInsEnded.get(folderKey(claudeDir)) || {}).said || ''; }

  /**
   * Resolves true once a login is there, in `claudeDir` (none given: ~/.claude), false when the wait runs out. Polled; the
   * credentials file may not exist yet. While that folder's login runs in a terminal, this is that login's wait (see
   * watchSignIn).
   */
  waitForLogin({ claudeDir, timeoutMs = LOGIN_WAIT_MS, intervalMs = this.loginPollMs } = {}) {
    if (this.signingIn(claudeDir)) return this.signIn.done;
    return new Promise((resolve) => {
      if (this.credentialsOf(claudeDir)) { resolve(true); return; }
      const t0 = Date.now();
      const timer = unref(setInterval(() => {
        if (this.credentialsOf(claudeDir)) { clearInterval(timer); resolve(true); }
        else if (Date.now() - t0 >= timeoutMs) { clearInterval(timer); resolve(false); }
      }, intervalMs));
    });
  }

  /** The login in `claudeDir` now (none given: ~/.claude), to tell a new one by. Kept in memory for the comparison, never shown. */
  loginStamp(claudeDir) { const c = this.credentialsOf(claudeDir); return c ? JSON.stringify(c) : ''; }

  /**
   * Wait for the login running in `terminal`, into `claudeDir` (none given: ~/.claude), as the one login, until a login
   * is there that was not there when it began, until the terminal is closed (on Windows it closes as the program ends),
   * or until the wait runs out. The credentials of an old login may still be there, so their being there is not enough.
   * Resolves true when a new login is there. `steer`, for a sign-in whose page opens where login planned it: the page
   * Claude Code hands the script in its folder is looked for until it comes, then opened (openSignInPage), or given to
   * the company's sign-in program when the steer has one (runSignInProgram, note 821); the folder goes with the
   * sign-in, and the program, still running, is stopped. `s.end(ok, why)` ends it, `why` kept for endedWhy: 'closed'
   * when the company's sign-in window was closed, else ''.
   * @param {{ plan: { argv: string[], where: string, private: boolean }|null, dir: string, email?: string,
   *   program?: { argv: string[], env: object }|null, folder: string }|null} [steer]  plan: null for a program with no
   *   browser known here; folder: the sign-in's, as folderKey keys it
   */
  watchSignIn(terminal, claudeDir, steer = null) {
    const was = this.loginStamp(claudeDir), t0 = Date.now();
    const landed = () => { const now = this.loginStamp(claudeDir); return !!now && now !== was; };
    let finish, pageTimer = null;
    // over: once it has ended; program: the company's sign-in program, while it runs (runSignInProgram)
    const s = { ...IN_TERMINAL, dir: folderKey(claudeDir), over: false, program: null, done: new Promise((resolve) => { finish = resolve; }),
      show: () => terminal.show(), close: () => { try { terminal.dispose(); } catch (_) { /* closed already */ } } };
    this.signInsEnded.delete(s.dir);   // a new sign-in there: none ended yet
    s.end = (ok, why = '') => {
      if (s.over) return;
      s.over = true; clearInterval(timer); clearInterval(pageTimer); closed.dispose();
      if (s.program) s.program.stop();
      if (steer) SignInBrowser.dropCatcher(steer.dir);
      if (this.signIn === s) this.signIn = null;
      this.signInsEnded.set(s.dir, { why, said: '' });
      finish(ok);
      this.signInOpened(s.dir, '');
      if (ok) this.loginChanged(claudeDir);   // a login landed: its reading, asked now
    };
    const timer = unref(setInterval(() => { if (landed()) s.end(true); else if (Date.now() - t0 >= LOGIN_WAIT_MS) s.end(false); }, this.loginPollMs));
    const closed = vscode.window.onDidCloseTerminal((t) => { if (t === terminal) s.end(landed()); });   // a last look, for a login made as it closed
    if (steer) {
      let told = false;
      pageTimer = unref(setInterval(() => {
        const url = SignInBrowser.caughtPage(steer.dir);
        if (!url) {
          // none yet, pageWaitMs on: Claude Code may not use BROWSER, or the script couldn't run, and the page may be
          // opening as before. Said so once, the account named; a page that comes later is still opened
          if (!told && Date.now() - t0 >= this.pageWaitMs) {
            told = true;
            this.trace('sign-in: no page was handed over in time (Claude Code may not use BROWSER, or its script couldn\'t run), so it is said as opened as before');
            if (steer.email) vscode.window.showInformationMessage(asBefore(steer.email));
          }
          return;
        }
        clearInterval(pageTimer);   // opened once: a page handed over again is the terminal's to show
        if (steer.program) this.runSignInProgram(url, steer, s); else this.openSignInPage(url, steer);
      }, this.pagePollMs));
    }
    this.signIn = s;
    return s.done;
  }

  // ---- where a sign-in opens (note 230, "Where a sign-in opens")
  /**
   * Whether a sign-in's page can be opened where its account is: on Linux or macOS, with the browser on this machine.
   * Not in a remote window, nor in VS Code on the web, whose browser is on another machine; not on Windows.
   */
  steerable() {
    if (process.platform !== 'linux' && process.platform !== 'darwin') return false;
    if (vscode.env.remoteName) return false;
    return !(vscode.UIKind && vscode.env.uiKind === vscode.UIKind.Web);
  }

  /**
   * Where a sign-in for `email` opens here, or in a private window when `privateWindow`: SignInBrowser.planOpening's
   * `{ argv, where, private }`, or null for a sign-in that opens as before (none can be steered here, there is nothing to
   * steer, no browser is known, or it can't be told).
   */
  async openingFor({ email, privateWindow = false } = {}) {
    if (!this.steerable()) return null;
    try { return await SignInBrowser.planOpening({ email, privateWindow, platform: process.platform, env: process.env, home: require('os').homedir() }); } catch (e) {
      this.trace(`sign-in: where its page opens couldn't be told, so it opens as before: ${(e && e.message) || e}`);
      return null;
    }
  }

  /** Whether a sign-in again could open its page in a private window here: what Sign In in a Private Window is offered by. */
  async privateOffered() { return !!(await this.openingFor({ privateWindow: true })); }

  /**
   * The page Claude Code handed over, `url`, opened as `plan` says, and where said, with the account to sign in as. A page
   * that isn't Anthropic's isn't opened: the terminal shows its link, and the account is named as for a sign-in that
   * opens as before. A browser that doesn't start leaves the page to the system's browser, as before, with that notice,
   * and so does no plan (a sign-in for the company's program, with no browser known here). `why`: the company's sign-in
   * program didn't open it (runSignInProgram), said first. Where it opened is told to onSignInOpened.
   */
  async openSignInPage(url, { plan, email, folder }, why = '') {
    if (!SignInBrowser.isSignInPage(url)) {
      this.trace('sign-in: the page Claude Code handed over isn\'t Anthropic\'s, so it isn\'t opened: the terminal shows its link');
      if (email) vscode.window.showInformationMessage(asBefore(email));
      return;
    }
    if (plan && await SignInBrowser.launch([...plan.argv, url])) {
      vscode.window.showInformationMessage(`Perch: ${why ? `${why}, so ` : ''}the sign-in opened in ${plan.where}${plan.private ? ', where no account is signed in' : ''}.${email ? ` Sign in there as ${email}.` : ''}`);
      this.signInOpened(folder, plan.where);
      return;
    }
    if (plan) this.trace(`sign-in: ${plan.argv[0]} didn't start, so the page goes to the system's browser`);
    // the address as a string, which VS Code opens as it is: a Uri's query it decodes and encodes again (ruling 7, note 411)
    Promise.resolve(vscode.env.openExternal(url)).catch((e) => this.trace(`sign-in: the page couldn't be opened: ${(e && e.message) || e}`));
    if (email) vscode.window.showInformationMessage(why ? `Perch: ${why}, so the sign-in opened in your browser: ${asBefore(email).slice('Perch: '.length)}` : asBefore(email));
    this.signInOpened(folder, 'your browser');
  }

  /**
   * The page Claude Code handed over, `url`, given to the company's sign-in program (`steer.program`, note 821), the
   * callback prefix after it: the `redirect_uri` the page names, on this machine. The program opens it in its own
   * browser, where the company's other sign-ins are, and once it runs it is said so, and where the page opened told;
   * one that can't be started (not installed yet, its company file already there, say) is said nothing of, and the
   * fallback below alone says where the page opened. Its end, unless the sign-in is over by then (which stopped it):
   * exit 0 with a callback line, requested here as the browser would have, and nothing more; exit 2, its window
   * closed, ends the sign-in as closing its terminal would ('closed'); anything else, and the page opens as planned
   * (openSignInPage), saying why. So does a page whose callback isn't on this machine, given to no program; one that
   * isn't Anthropic's isn't opened. The callback line holds a one-time code: never traced, shown or passed on.
   */
  async runSignInProgram(url, steer, s) {
    const anthropic = SignInBrowser.isSignInPage(url), prefix = anthropic ? SignInProgram.callbackOf(url) : '';
    if (!prefix) {
      if (anthropic) this.trace('sign-in: the page\'s callback isn\'t on this machine, so the company\'s sign-in program isn\'t run');
      return this.openSignInPage(url, steer, anthropic ? 'the sign-in\'s callback isn\'t on this machine' : '');
    }
    const run = s.program = SignInProgram.startSignInProgram([...steer.program.argv, url, prefix], { env: steer.program.env, timeoutMs: LOGIN_WAIT_MS });
    this.trace('sign-in: its page goes to the company\'s sign-in program');
    if (await run.started && !s.over) {
      vscode.window.showInformationMessage(`Perch: the sign-in opened in your company's sign-in window.${steer.email ? ` Sign in there as ${steer.email}.` : ''}`);
      this.signInOpened(s.dir, 'your company\'s sign-in window');
    }
    const r = await run.done;
    if (s.program === run) s.program = null;
    if (s.over) return;   // its answer is no longer wanted
    // its end, by its exit or signal: never its output, which may hold the callback's code
    const ended = `the company's sign-in program ${r.error ? `couldn't be started (${r.error})` : `ended with ${r.signal || `code ${r.code}`}`}`;
    if (r.code === 2) {
      this.trace(`sign-in: ${ended}, its window closed, so the sign-in ends`);
      this.closeSignIn(s, 'closed');
      return;
    }
    let why = r.code === 3 ? 'the company\'s sign-in program found no browser to open' : 'the company\'s sign-in program didn\'t open it', more = '';
    if (r.code === 0) {
      const line = SignInProgram.callbackLine(r.out, prefix);
      if (line && await SignInProgram.deliverCallback(line)) { this.trace(`sign-in: ${ended}, and its callback was answered`); return; }
      if (s.over) return;
      why = 'the company\'s sign-in program gave no sign-in back';
      more = line ? ', its callback unanswered' : ', giving no callback';
    }
    this.trace(`sign-in: ${ended}${more}, so the page opens as planned`);
    return this.openSignInPage(url, steer, why);
  }

  /**
   * Tells onSignInOpened where the page of the sign-in in folder `dir` (as folderKey keys it) opened, `where`, while
   * that sign-in waits; '' as it ends. Nothing once the window is closing.
   */
  signInOpened(dir, where) {
    if (this.disposed || typeof this.onSignInOpened !== 'function') return;
    if (where && !(this.signIn && this.signIn.dir === dir)) return;   // over meanwhile: its end has been told
    try { this.onSignInOpened(dir, where); } catch (e) { this.trace(`sign-in: where its page opened couldn't be told: ${(e && e.message) || e}`); }
  }

  // ---- a sign-in in a browser window (note 230, "A sign-in in a browser window")
  /**
   * Whether a sign-in here is one that ends with a code (codeSignIn): with VS Code in a browser, on Linux or macOS. The
   * page a terminal's sign-in opens comes back to this machine, where that browser isn't. Never in the VS Code app.
   */
  takesCode() { return !!vscode.UIKind && vscode.env.uiKind === vscode.UIKind.Web && (process.platform === 'linux' || process.platform === 'darwin'); }
  /** Where a sign-in pressed here goes on, as a panel says it: "Sign in …". */
  signInWhere() { return this.takesCode() ? 'on the page that opens' : 'in the terminal that opened'; }

  /**
   * A sign-in that ends with a code, up to its page: `claude auth login` as a terminal would run it, without one
   * (signInCode), so that the page it writes can be opened in the person's own browser, and its code asked for by
   * `asking.place` (watchCode). BROWSER is a program that does nothing: the page Claude Code opens itself is the one that
   * comes back to this machine. True once its code is waited for. False once it is over without a page, its run ended:
   * the sign-in is then the terminal's, unless it was ended meanwhile (`asking`, this.signInOpening: endSignIn, dispose).
   */
  async codeSignIn(asking, program, { claudeDir, email }) {
    const env = Object.assign({}, process.env);
    for (const [k, v] of Object.entries(Object.assign(signInEnv(claudeDir), { BROWSER: 'true' }))) { if (v === null) delete env[k]; else env[k] = v; }
    const run = asking.run = SignInCode.startCodeSignIn([program, '--settings', signInSettings(claudeDir), 'auth', 'login'].concat(email ? ['--email', email] : []), { env, pageWaitMs: this.pageWaitMs });
    const url = await run.page, wanted = () => !asking.ended && !this.disposed;
    if (url && wanted()) {
      this.trace('sign-in: this window is in a browser, so its page is the one that ends with a code');
      this.watchCode(run, url, { claudeDir, email, place: asking.place });
      return true;
    }
    run.stop();
    const r = await run.done;   // not two at once
    const why = r.error ? `couldn't be started without a terminal (${r.error})`
      : r.stopped ? 'gave no page that ends with a code in time' : `ended with ${r.signal || `code ${r.code}`} before it gave a page that ends with a code`;
    if (wanted()) this.trace(`sign-in: Claude Code ${why}, so it signs in in a terminal`);
    return false;
  }

  /**
   * Wait for the login of `run`, as the one login (watchSignIn's counterpart for a sign-in with a code): its page, `url`,
   * opened, its code asked for by `place`, and given to it. Over once Claude Code has ended, a moment later when its
   * login isn't seen yet; once that login is there and Claude Code doesn't end by itself; when the place is closed
   * before that ('cancelled', endedWhy); or when the wait runs out. Why Claude Code refused a code is kept for endedText:
   * its words are for the user, and never in the output, nor is the code or the link. Over without either, it is
   * 'unfinished' (endedWhy): no terminal shows what became of it.
   */
  watchCode(run, url, { claudeDir, email, place }) {
    const was = this.loginStamp(claudeDir), t0 = Date.now();
    const landed = () => { const now = this.loginStamp(claudeDir); return !!now && now !== was; };
    let finish, ended = false, last = null, checking = false, opening = true;
    const s = { where: place.where, finish: place.finish, dir: folderKey(claudeDir), over: false, done: new Promise((resolve) => { finish = resolve; }),
      show: () => place.show(), close: () => { /* its place is closed as it ends */ } };
    this.signInsEnded.delete(s.dir);
    s.end = (ok, why = '', said = '') => {
      if (s.over) return;
      s.over = true; clearInterval(timer); clearTimeout(last);
      run.stop();
      place.close();
      if (this.signIn === s) this.signIn = null;
      this.signInsEnded.set(s.dir, { why, said });
      finish(ok);
      if (ok) this.loginChanged(claudeDir);
    };
    // the login is there, and Claude Code writes its account a moment later, then ends: stopped only when it doesn't
    const timer = unref(setInterval(() => {
      if (!landed()) { if (Date.now() - t0 >= LOGIN_WAIT_MS) s.end(false, 'unfinished'); return; }
      if (ended) s.end(true); else if (!last) last = unref(setTimeout(() => s.end(true), this.codeEndMs));
    }, this.loginPollMs));
    run.done.then((r) => {
      if (s.over) return;
      ended = true;
      this.trace(`sign-in: Claude Code ended with ${r.signal || `code ${r.code}`}`);
      if (landed()) s.end(true);
      else if (r.code !== 0) s.end(false, r.said ? '' : 'unfinished', r.said);
      else last = unref(setTimeout(() => s.end(false, 'unfinished'), this.codeLandMs));   // seen a moment later: the Keychain's reading is kept a few seconds
    });
    this.signIn = s;
    place.open({
      email,
      give: async (text) => {
        if (checking) return {};
        const code = SignInCode.wholeCode(text);
        if (!code) return { text: NOT_WHOLE };
        checking = true; place.state('checking');
        const r = await run.give(code);
        if (r.over || s.over || landed()) return { ok: true };   // no other code is wanted; signed in, it may be slow to end
        checking = false; place.state('wanted');
        return { text: r.said || NOT_TAKEN };
      },
      copyLink: async () => { await vscode.env.clipboard.writeText(url); },
      cancel: () => { if (!landed()) this.closeSignIn(s, 'cancelled'); },   // too late once its login is there: its account is still to be written
      opening: () => opening,
    });
    // the address as a string, which VS Code opens as it is (openSignInPage). False: asked about the site, its person said no.
    // The place is shown again after it, whatever came of it: VS Code's question on the site takes the keyboard, and
    // doesn't give it back to a page of ours, so a code pasted there would go nowhere; and its list of the sites to trust
    // takes the place of the box at the top of the window
    const unopened = (why) => this.trace(`sign-in: the page couldn't be opened: ${why}`);
    Promise.resolve(vscode.env.openExternal(url)).then((opened) => { if (opened === false) unopened('not opened'); }, (e) => unopened((e && e.message) || e))
      .then(() => { opening = false; if (!s.over) place.show(); });
  }

  /**
   * The claude to log in with: the one the tabs run (agents.claude.executable, else the SDK's own, else the Claude Code
   * extension's), else one on PATH. '' when there is none.
   */
  loginProgram() {
    let p = null;
    try { p = this.claudeProgram(); } catch (_) { /* none to be had */ }
    p = p || { path: '', from: 'none' };
    return p.path || (p.from === 'sdk' ? sdkClaude() : '') || onPath('claude');
  }

  /**
   * Log in to the subscription, with Claude Code's own sign-in run in a terminal: in `claudeDir`, a sign-in profile's
   * folder of its own, else in ~/.claude. One at a time: pressed again while one waits, its terminal is brought back.
   * Given `email`, the account it is for, its page opens where that account is, or, with `privateWindow`, in a private
   * window, where this machine's browser allows (openingFor); else as before, with a notice naming the account. Given
   * `program`, the company's sign-in program (note 821), its page goes to that program wherever a page can be handed
   * over (steerable), the plan kept for when the program doesn't open it (runSignInProgram).
   * With VS Code in a browser it runs without a terminal: its page ends with a code (codeSignIn), asked for by
   * `codePlace`, else by a box at the top of the window (codeBox). In the terminal when Claude Code gives no such page.
   * Returns true when a sign-in was opened, false when none was.
   * @param {{ claudeDir?: string, email?: string, privateWindow?: boolean,
   *   program?: { argv: string[], env: object }|null, codePlace?: object|null }} [o]
   */
  async login({ claudeDir, email, privateWindow = false, program: companyProgram = null, codePlace = null } = {}) {
    if (this.busy()) { this.alreadyWaiting(); return false; }
    // Preferred: the CLI's own sign-in, `claude auth login`, in a terminal. The Claude Code panel is no way in: revealing
    // it shows the session already running there, which keeps the backend it started on and never offers a login page,
    // and a panel started under env.CLAUDE_CODE_USE_BEDROCK=1 in settings.json is on Bedrock and does not count as logged out.
    // That settings value is applied over the process environment, so it is overridden with --settings (Vertex's too),
    // and in the run's environment. A folder of its own is Claude Code's folder for the run (CLAUDE_CONFIG_DIR), so the
    // login lands there and ~/.claude is left as it is: given as the profile's process is given it, to the letter, as on
    // macOS the login's Keychain item is named from that string (meter.keychainService). What a sign-in's process runs
    // without (SIGN_IN_REMOVES, R34) is taken out too (signInEnv). The typed line carries that environment itself
    // (terminalRun), as the shell's startup files, or a tmux server they attach to, could otherwise put CLAUDE_CONFIG_DIR
    // back and sign another folder in, ~/.claude's main login included (R79); the terminal's own environment says the same
    const own = folderKey(claudeDir);
    const program = this.loginProgram();
    if (program) {
      if (this.takesCode()) {
        const asking = this.signInOpening = { dir: own, ended: false, place: codePlace || codeBox({ vscode }), run: null };
        // in the status bar: until Claude Code has given its page there is nothing else to see
        const progress = { location: vscode.ProgressLocation.Window, title: 'Opening Claude\'s sign-in page\u2026' };
        let waits;
        try { waits = await vscode.window.withProgress(progress, () => this.codeSignIn(asking, program, { claudeDir, email })); } finally { this.signInOpening = null; }
        if (waits || this.disposed || asking.ended) return waits;
      }
      // Where its page opens (note 230, "Where a sign-in opens"): Claude Code opens it with the program BROWSER names, here
      // a script in a folder of the sign-in's own that hands the page over (SignInBrowser.makeCatcher), and the page is
      // opened as planned (watchSignIn). Asked only where it can be steered, so a sign-in that can't opens at once. None
      // opens after the window closes, or after Remove ended it meanwhile (endSignIn). With the company's program (note
      // 821), the page is handed over for it even with no plan, which is then for when it doesn't open the page
      let opening = null, catcher = null;
      const toProgram = !!companyProgram && this.steerable();
      if (toProgram || (this.steerable() && (email || privateWindow))) {
        const asking = this.signInOpening = { dir: own, ended: false };
        try { opening = await this.openingFor({ email, privateWindow }); } finally { this.signInOpening = null; }
        if (this.disposed || asking.ended) return false;
      }
      if (opening || toProgram) {
        try { catcher = SignInBrowser.makeCatcher(this.context.globalStorageUri.fsPath); } catch (e) {
          this.trace(`sign-in: no folder for its page, so it opens as before: ${(e && e.message) || e}`);
        }
      }
      const env = signInEnv(claudeDir);
      const run = terminalRun(program, ['--settings', signInSettings(claudeDir), 'auth', 'login'].concat(email ? ['--email', email] : []), process.platform, catcher ? Object.assign({}, env, { BROWSER: catcher.helper }) : env);
      if (catcher) run.options.env = env;   // BROWSER on the typed line alone: the terminal's shell outlives the sign-in
      const terminal = vscode.window.createTerminal(Object.assign({ name: 'Claude login' }, run.options));
      terminal.show();
      if (run.text) terminal.sendText(run.text);
      this.watchSignIn(terminal, claudeDir, catcher ? { plan: opening, dir: catcher.dir, email, program: toProgram ? companyProgram : null, folder: own } : null);
      if (!catcher && email) vscode.window.showInformationMessage(asBefore(email));
      return true;
    }
    // a folder of its own has no other way in: the Claude Code panel signs ~/.claude in
    if (own) {
      vscode.window.showErrorMessage('Perch: found no claude program to sign in with, here or on PATH. Set agents.claude.executable to a claude program, then sign in.');
      return false;
    }
    // No program to run: the panel is the last resort. It shows its login page only when it starts logged out on the subscription.
    if (vscode.extensions.getExtension('anthropic.claude-code')) {
      for (const cmd of ['claude-vscode.editor.openLast', 'claude-vscode.sidebar.open']) {
        try { await vscode.commands.executeCommand(cmd); return true; } catch (_) { /* try the next */ }
      }
    }
    vscode.window.showErrorMessage('Perch: found no claude program to log in with, here or on PATH. Install the Claude Code extension, or set agents.claude.executable to a claude program, then log in.');
    return false;
  }

  /**
   * How to sign a sign-in's folder of its own out (Remove, note 230): Claude Code's own `auth logout`, by the program a
   * sign-in runs (loginProgram), in a sign-in terminal's environment (signInEnv), and, as the profile's process has them,
   * the keys and token blanked (SIGN_IN_CLEARS) and every cloud off, with Claude Code's own gateway (cloudSwitches), in
   * its settings too. With one of those on, exported or in ~/.claude/settings.json, Claude Code says it has logged out,
   * but only forgets the login: it isn't revoked, and stays good at Anthropic (tried with 2.1.321). The machine's Console
   * account is left alone (consoleAccountsIn). `{ argv, env }`, env whole, for a run without a shell; null when there is no
   * program. ~/.claude is signed in and out by its own Sign In only, and a folder that is a link is never signed out
   * through it (R58): asked for either, this throws.
   */
  logoutRun(claudeDir) {
    if (!folderKey(claudeDir)) throw new Error('~/.claude is never signed out here.');
    let link = false;
    try { link = fs.lstatSync(claudeDir).isSymbolicLink(); } catch (_) { /* nothing there */ }
    if (link) throw new Error(`${claudeDir} is a link: it is never signed out through it.`);
    const program = this.loginProgram();
    if (!program) return null;
    const env = Object.assign({}, process.env), sets = Object.assign(cloudSwitches(false), consoleAccountsIn(claudeDir));
    for (const [k, v] of Object.entries(signInEnv(claudeDir))) { if (v === null) delete env[k]; else env[k] = v; }
    for (const k of SIGN_IN_CLEARS) env[k] = '';
    return { argv: [program, '--settings', JSON.stringify({ env: sets }), 'auth', 'logout'], env: Object.assign(env, sets) };
  }

  /**
   * The sign-in waiting in `claudeDir`, a folder of its own, if one is (Remove): over without a login, its terminal
   * closed. One still asking where its page opens opens no terminal once answered; nor does one whose page that ends
   * with a code is still to come, its run stopped.
   */
  endSignIn(claudeDir) {
    const key = folderKey(claudeDir), opening = this.signInOpening;
    if (!key) return;
    if (opening && opening.dir === key) { opening.ended = true; if (opening.run) opening.run.stop(); }
    if (!this.signingIn(claudeDir)) return;
    this.closeSignIn(this.signIn);
  }

  /** Sign-in `s` over without a login, `why` kept for endedWhy, then its terminal closed, as closing it would. */
  closeSignIn(s, why = '') {
    s.end(false, why);
    s.close();
  }

  dispose() {
    this.disposed = true;              // a reading that comes after is told to no one
    clearInterval(this.pollTimer); clearInterval(this.retryTimer); clearTimeout(this.credDebounce); clearTimeout(this.shareDebounce);
    if (this.credWatcher) this.credWatcher.close();
    if (this.shareWatcher) this.shareWatcher.close();
    if (this.signIn) this.signIn.end(false);
    if (this.signInOpening && this.signInOpening.run) this.signInOpening.run.stop();
    for (const d of this.disposables) d.dispose();
  }
}

module.exports = { MeterHost, folderKey };
