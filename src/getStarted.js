'use strict';
// The host of Agentic Works' Get started page (src/getStartedPage.js): one editor tab at a time, kept alive while hidden and
// not brought back after a reload. It sends the page its state (the steps shown for the parts that are on, in the
// company file's words and order, each ticked once its signal is true and kept done in globalState) and answers the
// page's messages through the parts' own commands (perch.connectClaude.request, jay.signInWith, chirp.signIn, ...)
// and Agentic Works' (the walkthrough's commands, Connect Your Tools' host). A key or token the page sends goes to the
// command only: nothing posted holds one, and only a message's type and an error's text are logged. A reply that
// comes after the page closed is dropped. Each step carries its details, rendered here (src/stepDetails.js); a link
// clicked in them is opened in the browser when it is https, and ignored otherwise. (Design: docs/notes/101-agentic-works.md,
// "Settled while planning 0.5", and the 0.5.2 bullet.)
//
// With the company file's gateway.openTabOnTalk (0.5.4), the talk step has no New Claude Tab / New Codex Tab: once
// the gateway is ready (perch.gatewayReady now, not a Not Now), while this page is open, the step not done and the
// Agents part running, a Claude tab on the gateway opens by itself beside the page (agenticWorks.newClaudeGatewayTab), unless
// a Perch tab is already open (perch.sessionCount, which counts the tabs a reload brings back). One open at a time,
// at most once per window, and never again once one has opened (AUTO_TAB_KEY); a failed open is tried again a few
// times while the page is open. With no Perch tab open, the step offers Open Claude Tab.
// The Teams step's own sign-in is started in place ({ inPlace: true }): the device code (chirp.signInCode, read
// while chirp.signInCodeWaiting) shows in the step with Copy code & open (chirp.copyCode) and Cancel
// (chirp.cancelSignIn), and is never logged.
// With the company file's email section (0.5.7), the email step after GitHub asks for the user's address on the
// company's domain (emailSave), kept in globalState EMAIL_KEY, which Agentic Works' parts share: the Agents part gives it to
// the gateway's key helper and Connect Your Tools to its sign-in commands, in the environment variable email.env. It
// fills the Jira form's email too. It is never logged. Not Now ticks the step with nothing saved. With the email
// section's gitOrgs, each save also has git commit as the address in those organizations' repos (src/gitIdentity.js),
// and the page shows a line saying what git does with it; an address saved before that gets git set once, at a start
// (applySavedGitAddress).
const { randomBytes } = require('node:crypto');
const { getStartedHtml } = require('./getStartedPage');
const { stepDetails, httpsUrl } = require('./stepDetails');
const { companyEmail, companyEmailEnv, EMAIL_KEY } = require('./company');
const { gitAddressLine } = require('./gitIdentity');
const { startCodeCommand, DEVICE_CODE_ENV } = require('./codeCommand');

const VIEW_TYPE = 'agenticWorks.getStarted';
const DONE_KEY = 'agenticWorks.getStarted.done';
// a Claude tab was opened by itself for the talk step (gateway.openTabOnTalk): never again, after a reload too
const AUTO_TAB_KEY = 'agenticWorks.getStarted.autoTabOpened';
// a failed open is tried again after these waits, while the page stays open
const AUTO_TAB_RETRIES_MS = [1000, 3000, 10000];
// what git was last set for from the saved address (src/gitIdentity.js): the address and the company's organizations,
// in lower case and sorted, as one string; at a start, git is set again only when they aren't these
const GIT_APPLIED_KEY = 'agenticWorks.email.gitApplied';
const gitApplied = (address, orgs) => [address, ...orgs.map((o) => o.toLowerCase()).sort()].join(' ');
const OPEN_GATEWAY_TAB = 'agenticWorks.newClaudeGatewayTab';
const TAB_OPEN = ['opened', 'revealed'];   // perch.openGatewayTab's answers when a tab is there
const ORDER_COMPANY = ['github', 'email', 'claude', 'agents', 'tools', 'teams', 'jira', 'secrets', 'codebase', 'parts'];
const ORDER_AGENTIC_WORKS = ['claude', 'agents', 'teams', 'jira', 'github', 'secrets', 'codebase', 'parts'];
const STEP_IDS = [...new Set([...ORDER_COMPANY, ...ORDER_AGENTIC_WORKS])];
const NAMES = {
  github: 'Sign in to GitHub', agents: 'Talk to Claude or Codex', teams: 'Sign in to Teams', jira: 'Connect Jira and Confluence',
  secrets: 'Check messages for secrets', codebase: 'Search your code by meaning', parts: 'Choose your parts',
};
// the part a step belongs to: shown while that part is on and not failed
const PART_OF = { github: 'pullRequests', claude: 'agents', agents: 'agents', secrets: 'agents', codebase: 'agents', teams: 'teams', jira: 'jira' };
// a step done on the page shows its part's view in the side bar: [part, view container]; the walkthrough done, Repos
const VIEW_OF = { github: ['repos', 'gannet'], claude: ['agents', 'perch'], agents: ['agents', 'perch'], teams: ['teams', 'chirp'], jira: ['jira', 'jay'] };
const FINISHED_VIEW = ['repos', 'gannet'];
const NOT_NOW = { claude: 'agenticWorks.connectClaudeNotNow', tools: 'agenticWorks.toolsNotNow', codebase: 'agenticWorks.codebaseSearchNotNow' };
const NEW_TAB = { claude: 'agenticWorks.newClaudeTab', codex: 'agenticWorks.newCodexTab' };
const GREETING = { fill: 'Hello' };   // typed in the talk step's new tab, whose box takes the focus: Enter sends it
// GitHub's sign-in, by its phase (src/githubSignIn.js)
const WAIT_GITHUB = { starting: "Starting GitHub's sign-in…", code: 'Copy the code, then enter it on GitHub in your browser.',
  // gh waits on a code this page has none of to show (a wording of gh's not known here): gh from 2.101 copies the
  // code itself where it can, so pasting it on GitHub's page may well work; the step offers that page and Cancel
  nocode: "This page couldn't read the code gh printed. gh may have copied it for you: open GitHub and paste it there. If that doesn't work, cancel and run gh auth login in a terminal.",
  finishing: 'Setting up git to use your sign-in…' };
const GIT_NOT_SET_UP = "Signed in, but git isn't set up to use it: run gh auth setup-git in a terminal.";
const WAIT_BROWSER = 'Finish signing in in your browser.';
const WAIT_CLAUDE = 'Signing in to Claude in the terminal…';
// the company's key helper is running (Get a key, with gateway.keyCommand): in the Agents part, which keeps the key
const waitKey = (name) => `Getting your ${name} key…`;
// the helper's last line, as a sentence after it: what it is doing (signing in, a window open)
const asSentence = (line) => { const t = str(line).trim(); return t ? t[0].toUpperCase() + t.slice(1) + (/[.!?…]$/.test(t) ? '' : '.') : ''; };
// chirp.signIn resolved but chirp.signedIn isn't true: cancelled, failed, offline, or the admin-approval wall
const TEAMS_NOT_SIGNED_IN = "Teams isn't signed in. Try again, or see the Teams view for why.";
// a configuration change of these refreshes the page
const WATCHED_SETTINGS = ['agenticWorks', 'agents.codebaseIndex.enabled', 'agents.secretCheck.enabled', 'jira', 'teams.signIn.tokenFile'];

const errorMessage = (e) => (e && e.message) || String(e);
const str = (v) => (typeof v === 'string' ? v : '');

class GetStarted {
  // `agenticWorks`: Agentic Works (src/extension.js); `store`: its globalState; `ghLogins`: the accounts gh is signed in to;
  // `gitAddress`: src/gitIdentity.js's setCompanyGitAddress (a fake in tests)
  constructor({ agenticWorks, vscode, store, ghLogins, log, gitAddress }) {
    this.agenticWorks = agenticWorks;
    this.vscode = vscode;
    this.store = store;
    this.ghLogins = ghLogins;
    this.gitAddress = gitAddress;
    this.log = log;
    this.panel = null;
    this.logins = [];
    // claude: how many subscription logins are out (perch.connectClaude.request answers only once one ends)
    // key: how many Get a key requests with the company's key helper are out
    this.waiting = { teams: false, claude: 0, key: 0 };
    // while a key is being fetched, Agents is asked what its helper is doing (keyStatus) every keyPollMs
    this.keyProgress = '';
    this.keyPollMs = 1000;
    this.keyPollTimer = null;
    this.notes = { teams: '', github: '' };
    // the talk step's tab (gateway.openTabOnTalk): an open out, a retry's timer, how many tried, done for this window
    this.autoTab = { inFlight: false, timer: null, tries: 0, settled: false, firstRun: false };
    this.autoTabRetriesMs = AUTO_TAB_RETRIES_MS;   // a test makes them short
    // Teams' device code while the page's sign-in waits on it (chirp.signInCode); gen drops an answer that is stale
    this.teamsCode = null;
    this.teamsCodeGen = 0;
    // the company's program showing Microsoft's code page (teams.codeCommand), while it runs: { userCode, stop }
    this.teamsHelper = null;
    this.subs = [];
    if (agenticWorks.contexts) this.subs.push(agenticWorks.contexts.onChange((key) => {
      if (key === 'chirp.signInCodeWaiting') this.readTeamsCode();
      this.refresh();
    }));
    this.subs.push(vscode.workspace.onDidChangeConfiguration((e) => {
      if (WATCHED_SETTINGS.some((k) => e.affectsConfiguration(k))) this.refresh();
    }));
  }

  /** While a key is being fetched: ask Agents what its helper is doing, and again in keyPollMs. */
  schedulePoll() {
    if (this.disposed || this.keyPollTimer || this.waiting.key <= 0) return;
    this.keyPollTimer = setTimeout(() => { this.keyPollTimer = null; this.pollKey(); }, this.keyPollMs);
    if (this.keyPollTimer.unref) this.keyPollTimer.unref();
  }
  async pollKey() {
    if (this.waiting.key <= 0) return;
    try {
      const replies = await this.vscode.commands.executeCommand('perch.connectClaude.request', { type: 'keyStatus' });
      const st = Array.isArray(replies) ? replies.find((r) => r && r.type === 'gatewayKeyStatus') : null;
      const progress = st && st.running ? str(st.progress) : '';
      if (this.waiting.key > 0 && progress !== this.keyProgress) { this.keyProgress = progress; this.refresh(); }
    } catch (_) { /* Agents went away: its answer to getKey ends the wait */ }
    this.schedulePoll();
  }

  open() {
    if (this.panel) {
      this.panel.reveal();
      return this.panel;
    }
    const vscode = this.vscode;
    const panel = vscode.window.createWebviewPanel(VIEW_TYPE, 'Get started', vscode.ViewColumn.Active,
      { enableScripts: true, retainContextWhenHidden: true, localResourceRoots: [] });
    this.panel = panel;
    this.watching = false;
    const messages = panel.webview.onDidReceiveMessage((m) => this.onMessage(m));
    panel.onDidDispose(() => {
      messages.dispose();
      if (this.panel === panel) { this.panel = null; this.stopAutoTabRetry(); }
    });
    panel.webview.html = getStartedHtml({ nonce: randomBytes(16).toString('hex'), cspSource: panel.webview.cspSource });
    // every row checked once, as Connect Your Tools' panel does when it opens
    if (this.agenticWorks.hasTools()) {
      const tools = this.agenticWorks.toolsNow();
      Promise.resolve().then(() => tools.checkAll())
        .catch((err) => this.log(`Get started: the tools check failed: ${errorMessage(err)}`));
    }
    this.readLogins();
    return panel;
  }

  reveal() { if (this.panel) this.panel.reveal(); }

  readLogins() {
    Promise.resolve().then(() => this.ghLogins()).catch(() => []).then((logins) => {
      this.logins = Array.isArray(logins) ? logins : [];
      this.refresh();
    });
  }

  // ---- state

  company() { const c = this.agenticWorks.company; return c && c.ok ? c.company : null; }

  // a part is "on" while its switch is on and it has not failed
  on(id) { return this.agenticWorks.parts.has(id) && this.agenticWorks.isEnabled(id) && !this.agenticWorks.entry(id).failed; }

  // a part has started (its commands are registered): a key or token is sent to its command only then, so it never
  // leaves the extension host for a command that isn't there yet
  running(id) { return this.agenticWorks.parts.has(id) && this.agenticWorks.state(id) === 'on'; }

  title(id, dflt) { return this.agenticWorks.parts.has(id) ? this.agenticWorks.entry(id).part.title : dflt; }

  rowFor(section) {
    if (!this.agenticWorks.hasTools()) return '';
    const file = this.vscode.workspace.getConfiguration(section).get('signIn.tokenFile', '');
    return (typeof file === 'string' && file && this.agenticWorks.toolsNow().rowForTokenFile(file)) || '';
  }

  ctx(k) { return !!(this.agenticWorks.contexts && this.agenticWorks.contexts.get(k) === true); }

  // the company file's gateway.openTabOnTalk: the talk step's tab opens by itself
  autoTabOn() { const c = this.company(); return !!(c && c.gateway && c.gateway.openTabOnTalk); }

  // Each step's signal now
  signals() {
    const ctx = (k) => this.ctx(k);
    const c = this.company();
    const tools = this.agenticWorks.tools;
    return {
      github: ctx('kestrel.signedIn'),
      claude: c && c.gateway ? ctx('perch.gatewayReady') : ctx('perch.claudeConnected'),
      // a company gateway's talk step: the gateway answered a tab (a message sent may have been refused)
      agents: c && c.gateway ? ctx('perch.gatewayAnswered') : ctx('perch.messageSent'),
      tools: !!(tools && tools.allConnected()),
      teams: ctx('chirp.signedIn'),
      jira: ctx('jay.signedIn'),
      codebase: this.vscode.workspace.getConfiguration('agents').get('codebaseIndex.enabled') === true,
      email: !!this.email(),
      parts: false,
    };
  }

  done() { return { ...(this.store.get(DONE_KEY) || {}) }; }

  markDone(...ids) {
    const done = this.done();
    const fresh = ids.filter((id) => !done[id]);
    if (!fresh.length) return done;
    for (const id of fresh) done[id] = true;
    Promise.resolve(this.store.update(DONE_KEY, done)).catch((err) => this.log(`Get started: could not record a step: ${errorMessage(err)}`));
    if (this.panel && this.watching) this.showViewFor(fresh, done);
    return done;
  }

  // Only for steps done while the page is open, after it first showed (those done before switch nothing), and really
  // done (not Not Now'd): the side bar shows the first one's view, or Repos once no step is left; then the page takes the keyboard back.
  showViewFor(fresh, done) {
    const order = this.company() ? ORDER_COMPANY : ORDER_AGENTIC_WORKS;
    const finished = !order.some((id) => this.shown(id) && !done[id]);
    const really = this.signals();   // done, not Not Now'd
    const id = order.find((x) => fresh.includes(x) && really[x] && VIEW_OF[x] && this.on(VIEW_OF[x][0]));
    const view = finished && this.on(FINISHED_VIEW[0]) ? FINISHED_VIEW : id ? VIEW_OF[id] : null;
    if (!view) return;
    const panel = this.panel;
    Promise.resolve(this.vscode.commands.executeCommand(`workbench.view.extension.${view[1]}`))
      .then(() => { if (this.panel === panel) panel.reveal(panel.viewColumn, false); })
      .catch((err) => this.log(`Get started: could not show the ${view[0]} view: ${errorMessage(err)}`));
  }

  // The Agents part's word that the gateway refuses the saved key (perch.gatewayRefused: its reason, or true without one)
  refusal() {
    const c = this.company();
    const raw = this.agenticWorks.contexts && this.agenticWorks.contexts.get('perch.gatewayRefused');
    if (!(c && c.gateway) || !raw) return null;
    return { reason: typeof raw === 'string' ? raw : '' };
  }

  // A refused key undoes the gateway's two steps and the record that the talk step's tab opened, so that a working key
  // takes the user through them again, the tab opening by itself as for someone new (Sean, 2026-11-27)
  forgetGatewaySteps() {
    if (!this.refusal()) return;
    const done = this.done();
    if (done.claude || done.agents) {
      delete done.claude; delete done.agents;
      Promise.resolve(this.store.update(DONE_KEY, done)).catch((err) => this.log(`Get started: could not record a step: ${errorMessage(err)}`));
    }
    if (this.store.get(AUTO_TAB_KEY)) {
      Promise.resolve(this.store.update(AUTO_TAB_KEY, undefined)).catch((err) => this.log(`Get started: could not record the Claude tab: ${errorMessage(err)}`));
    }
    Object.assign(this.autoTab, { settled: false, tries: 0 });
  }

  // Every step whose signal is true is recorded done; done is cleared only for the gateway's steps, by a refused key
  noteDone() {
    this.forgetGatewaySteps();
    const s = this.signals();
    return this.markDone(...Object.keys(s).filter((id) => s[id]));
  }

  // the Agents part's secret check (on by default): on in this window, and whether this workspace's settings turned it off
  secretCheck() {
    const cfg = this.vscode.workspace.getConfiguration('agents');
    const at = cfg.inspect('secretCheck.enabled') || {};
    return { on: cfg.get('secretCheck.enabled') !== false, offHere: at.workspaceValue === false };
  }

  // the address the email step saved, while it is still one on the company's domain
  email() { return companyEmail(this.company(), this.store.get(EMAIL_KEY)); }

  // An address saved before git was set from it (before Agentic Works did that, or before the company file listed its
  // organizations, or one more of them): git is set for it once, at a start, as a save would. Not again until the
  // address or the organizations change (GIT_APPLIED_KEY), so that git config the person changed by hand stays as they
  // left it. A message says what was set when git changed (not in a window that found another had just set it); a
  // failure is logged, without the address, and tried again at the next start.
  async applySavedGitAddress() {
    const c = this.company();
    const orgs = c && c.email ? c.email.gitOrgs : [];
    const address = this.email();
    if (!address || !orgs.length || this.store.get(GIT_APPLIED_KEY) === gitApplied(address, orgs)) return;
    const result = await Promise.resolve().then(() => this.gitAddress(address, orgs)).catch((err) => ({ ok: false, error: errorMessage(err) }));
    if (!result || !result.ok) {
      const why = str(result && result.error).split(address).join('your address') || 'no answer';
      this.log(`Get started: git isn't set for your company's repos: ${why}`);
      return;
    }
    await this.gitWasSet(gitApplied(address, orgs));
    if (result.changed) Promise.resolve(this.vscode.window.showInformationMessage(gitAddressLine(result, address))).catch(() => {});
  }

  // what git was set for (gitApplied), so that a start doesn't set it again; undefined: git wasn't set, and the next
  // start sets it
  async gitWasSet(applied) {
    await Promise.resolve(this.store.update(GIT_APPLIED_KEY, applied))
      .catch((err) => this.log(`Get started: could not record whether git was set: ${errorMessage(err)}`));
  }

  shown(id) {
    if (id === 'tools') return this.agenticWorks.hasTools();
    if (id === 'email') { const c = this.company(); return !!(c && c.email); }
    if (id === 'parts') return true;
    return this.on(PART_OF[id]);
  }

  // a step shown and neither done nor Not Now'd: Agentic Works reopens the page at each start until there is none
  unfinished() {
    const done = this.noteDone();
    return (this.company() ? ORDER_COMPANY : ORDER_AGENTIC_WORKS).some((id) => this.shown(id) && !done[id]);
  }

  state() {
    const c = this.company();
    const done = this.noteDone();
    const teamsSigned = !!(this.agenticWorks.contexts && this.agenticWorks.contexts.get('chirp.signedIn') === true);
    if (teamsSigned) this.waiting.teams = false;
    const names = {
      ...NAMES,
      email: (c && c.steps.email) || 'Your email',
      claude: (c && c.steps.gateway) || 'Connect Claude',
      tools: (c && c.steps.tools) || 'Connect your tools',
      agents: (c && c.steps.talk) || NAMES.agents,
    };
    const gwName = (c && c.gateway && c.gateway.name) || '';
    const autoTab = this.autoTabOn();
    // the code shows while the page's own sign-in waits on it, and goes once signed in or cancelled
    const teamsCode = !teamsSigned && this.waiting.teams && this.ctx('chirp.signInCodeWaiting') ? this.teamsCode : null;
    const gh = this.agenticWorks.github ? this.agenticWorks.github.flow.state : null;
    const waiting = { github: gh ? WAIT_GITHUB[gh.phase] || '' : '', teams: this.waiting.teams ? WAIT_BROWSER : '',
      claude: this.waiting.claude > 0 ? WAIT_CLAUDE : this.waiting.key > 0 && gwName ? [waitKey(gwName), asSentence(this.keyProgress)].filter(Boolean).join(' ') : '' };
    // the details in the company file's words; the gateway step's are the company gateway's while one is named
    const words = { gateway: gwName, title: str(c && c.title) };
    const steps = (c ? ORDER_COMPANY : ORDER_AGENTIC_WORKS).filter((id) => this.shown(id))
      .map((id) => ({ id, name: names[id], done: !!done[id], waiting: waiting[id] || '',
        details: stepDetails(id, { companyGateway: !!gwName, autoTab, words, note: c && c.notes ? c.notes[id] : '' }) }));
    const jira = this.vscode.workspace.getConfiguration('jira');
    const jiraFile = jira.get('signIn.tokenFile', '');
    // the site the user set (user scope only, as the Jira part reads it: never a workspace's), else the company file's;
    // the email is the one the email step saved, else the company file's. The page fills both in unless the user has
    // typed another.
    const userSite = (jira.inspect('site') || {}).globalValue;
    const jiraSite = str(userSite) || str(c && c.jira && c.jira.site);
    const saved = this.email();
    return {
      title: `Get started with ${(c && c.title) || 'Agentic Works'}`,
      steps,
      email: c && c.email ? { domain: c.email.domain, example: c.email.example, value: saved } : null,
      claude: { companyGateway: gwName, keyCommand: !!(c && c.gateway && c.gateway.keyCommand), keyRunning: this.waiting.key > 0, refused: this.refusal() },
      agents: { autoTab, openTab: autoTab && this.offerTab() },
      github: { logins: [...this.logins], running: !!gh, phase: gh ? gh.phase : '', code: gh && gh.code ? { ...gh.code } : null, note: this.notes.github },
      teams: { rowId: this.rowFor('teams'), note: teamsSigned ? '' : this.notes.teams, code: teamsCode ? { ...teamsCode } : null },
      secretCheck: this.secretCheck(),
      jira: { rowId: this.rowFor('jira'), site: jiraSite, email: saved || str(c && c.jira && c.jira.email), form: !(typeof jiraFile === 'string' && jiraFile) },
      parts: [...this.agenticWorks.parts.values()].map((e) => ({ id: e.part.id, title: e.part.title, on: this.agenticWorks.isEnabled(e.part.id) })),
    };
  }

  // ---- to the page: a post to a page that has closed (or been replaced) is dropped

  post(m, panel = this.panel) {
    if (!panel || panel !== this.panel) return;
    Promise.resolve(panel.webview.postMessage(m)).catch(() => { /* the page just closed */ });
  }

  refresh() {
    if (this.disposed) return;
    try {
      if (!this.panel) { this.noteDone(); return; }
      this.maybeOpenTab();
      this.post({ type: 'state', state: this.state() });
      this.watching = true;   // from here, a step done shows its view
    } catch (err) {
      this.log(`Get started: the state could not be sent: ${errorMessage(err)}`);
    }
  }

  rows(rows) { this.post({ type: 'rows', rows }); }

  // ---- from the page

  async onMessage(m) {
    if (!m || typeof m.type !== 'string') return;
    const panel = this.panel;
    const run = (id, ...a) => this.vscode.commands.executeCommand(id, ...a);
    try {
      switch (m.type) {
        case 'ready':
          this.post({ type: 'state', state: this.state() }, panel);
          if (panel === this.panel) this.watching = true;
          if (this.agenticWorks.hasTools()) this.post({ type: 'rows', rows: this.agenticWorks.toolsNow().rows() }, panel);
          break;
        case 'agents': {
          const notRunning = { type: 'agents', error: `${this.title('agents', 'Agents')} isn't running.` };
          if (!this.running('agents')) { this.post(notRunning, panel); break; }
          // Claude's login answers only once it ends: the step says it is waiting until then
          const of = m.request && typeof m.request.type === 'string' ? m.request.type : '';
          const login = of === 'subscription';
          // Get a key with the company's key helper: the step says so until it ends (the key stays in the Agents part)
          const c = this.company();
          const keyRun = of === 'getKey' && !!(c && c.gateway && c.gateway.keyCommand);
          const waits = login ? 'claude' : keyRun ? 'key' : '';
          if (waits) { this.waiting[waits]++; this.refresh(); }
          if (waits === 'key') this.schedulePoll();
          let reply;
          try {
            const replies = await run('perch.connectClaude.request', m.request);
            reply = { type: 'agents', replies: Array.isArray(replies) ? replies : [], of };
          } catch (err) {
            this.log(`Get started: agents: ${errorMessage(err)}`);
            reply = notRunning;
          } finally {
            if (waits) this.waiting[waits]--;
            if (waits === 'key' && this.waiting.key <= 0) { clearTimeout(this.keyPollTimer); this.keyPollTimer = null; this.keyProgress = ''; }
          }
          this.post(reply, panel);
          if (waits) this.refresh();
          break;
        }
        case 'jiraForm': {
          const notRunning = { type: 'jira', error: `${this.title('jira', 'Jira')} isn't running.` };
          if (!this.running('jira')) { this.post(notRunning, panel); break; }
          let reply;
          try {
            const error = await run('jay.signInWith', { site: str(m.site), email: str(m.email), token: str(m.token) });
            reply = { type: 'jira', error: typeof error === 'string' && error ? error : null };
          } catch (err) {
            this.log(`Get started: jiraForm: ${errorMessage(err)}`);
            reply = notRunning;
          }
          this.post(reply, panel);
          break;
        }
        case 'github': this.githubSignIn(); break;
        case 'githubCopyCode': await this.agenticWorks.copyGithubCode(); break;
        case 'githubOpenPage': await this.agenticWorks.openGithubPage(); break;
        case 'githubCancel': this.agenticWorks.cancelGithubSignIn(); break;
        case 'newTab': if (NEW_TAB[m.kind]) await run(NEW_TAB[m.kind], GREETING); break;
        case 'openTab': if (this.autoTabOn() && this.running('agents')) await this.openTabNow(); break;
        case 'teamsCopyCode': {
          // chirp.copyCode copies the code and opens the page itself: only while a code with an https page waits. With
          // the company's teams.codeCommand, its program shows the page instead
          if (!(this.teamsCode && httpsUrl(this.teamsCode.verificationUri) && this.running('teams'))) break;
          const c = this.company();
          if (c && c.teams && c.teams.codeCommand) await this.openTeamsCodePage(c);
          else await run('chirp.copyCode');
          break;
        }
        case 'teamsCancel': if (this.running('teams')) await run('chirp.cancelSignIn'); break;
        case 'emailSave': {
          const c = this.company();
          if (!c || !c.email) break;
          const value = companyEmail(c, m.email);
          if (!value) { this.post({ type: 'email', error: `Enter your address ending in @${c.email.domain}.` }, panel); break; }
          await this.store.update(EMAIL_KEY, value);
          this.markDone('email');
          this.post({ type: 'email', error: null }, panel);
          this.refresh();
          // with the company's GitHub organizations, git commits as the address in their repos; once git is done, the
          // page says what it did
          const orgs = c.email.gitOrgs;
          if (orgs.length) {
            const result = await Promise.resolve().then(() => this.gitAddress(value, orgs)).catch((err) => ({ ok: false, error: errorMessage(err) }));
            this.post({ type: 'email', git: gitAddressLine(result, value) }, panel);
            // kept when set; else forgotten, so that the next start sets it (a save may have stopped partway)
            await this.gitWasSet(result && result.ok ? gitApplied(value, orgs) : undefined);
          }
          break;
        }
        case 'notNow':
          if ((m.step === 'email' || m.step === 'secrets') && this.shown(m.step)) { this.markDone(m.step); this.refresh(); break; }
          if (!NOT_NOW[m.step]) break;
          this.markDone(m.step);
          this.refresh();
          await run(NOT_NOW[m.step]);
          break;
        case 'secretsOn': {
          // Keep it on, or Turn it on: an off at the user or workspace level is taken away, so the default (on) holds
          const cfg = this.vscode.workspace.getConfiguration('agents');
          const at = cfg.inspect('secretCheck.enabled') || {};
          const T = this.vscode.ConfigurationTarget;
          this.markDone('secrets');
          try {
            if (at.globalValue === false) await cfg.update('secretCheck.enabled', undefined, T.Global);
            if (at.workspaceValue === false) await cfg.update('secretCheck.enabled', undefined, T.Workspace);
          } catch (err) { this.log(`Get started: could not turn the secret check on: ${errorMessage(err)}`); }
          this.refresh();
          break;
        }
        case 'codebaseOn':
          this.markDone('codebase');
          this.refresh();
          await run('agenticWorks.codebaseSearchOn');
          break;
        case 'partsDone': this.markDone('parts'); this.refresh(); break;
        case 'openSettings':
          this.markDone('parts');
          this.refresh();
          await run('agenticWorks.openSettings');
          break;
        case 'teamsSignIn': await this.teamsSignIn(); break;
        case 'jiraSignIn': await this.agenticWorks.toolSignIn('jira', 'jay.signIn', { panel: false }); break;
        case 'part': {
          if (!this.agenticWorks.parts.has(m.id) || typeof m.on !== 'boolean') break;
          this.markDone('parts');
          const T = this.vscode.ConfigurationTarget;
          // the configuration change starts or stops the part (and refreshes the page); a refused stop puts it back
          await this.vscode.workspace.getConfiguration('agenticWorks').update(`${m.id}.enabled`, m.on, T.Global);
          break;
        }
        case 'tool':
          if (m.message && typeof m.message === 'object') await this.agenticWorks.onToolsMessage(m.message, { reveal: () => this.reveal() });
          break;
        case 'openLink': {
          // a link in a step's details: https only, opened in the browser; any other is ignored
          const url = httpsUrl(m.url);
          if (url) await this.vscode.env.openExternal(this.vscode.Uri.parse(url));
          break;
        }
        default: break;
      }
    } catch (err) {
      this.log(`Get started: ${m.type}: ${errorMessage(err)}`);
    }
  }

  // GitHub's sign-in on the page (Agentic Works' startGithubSignIn): the step shows its phase and code while it runs
  githubSignIn() {
    if (!this.agenticWorks.github) this.notes.github = '';
    this.agenticWorks.startGithubSignIn();
    this.refresh();
  }

  // How it went, from Agentic Works, whoever started it: a reason left on the step, unless cancelled; the logins read again
  githubDone(r) {
    this.notes.github = r.ok ? (r.gitSetUp ? '' : GIT_NOT_SET_UP) : r.cancelled ? '' : r.error || '';
    this.refresh();
    this.readLogins();
  }

  // With a tools row for teams.signIn.tokenFile, that row signs in in the page; else Teams' own sign-in in the
  // browser, and the step waits until chirp.signedIn. chirp.signIn resolves quietly when the sign-in doesn't finish
  // (cancelled, failed, offline, admin approval needed): then the waiting line goes and a short note says so.
  async teamsSignIn() {
    const viaRow = !!this.rowFor('teams');
    if (!viaRow) {
      this.waiting.teams = true;
      this.notes.teams = '';
      this.refresh();
    }
    try {
      await this.agenticWorks.toolSignIn('teams', 'chirp.signIn', { panel: false, args: [{ inPlace: true }] });
    } catch (err) {
      this.waiting.teams = false;
      this.refresh();
      throw err;
    }
    if (viaRow) return;
    if (!(this.agenticWorks.contexts && this.agenticWorks.contexts.get('chirp.signedIn') === true)) {
      this.waiting.teams = false;
      this.notes.teams = TEAMS_NOT_SIGNED_IN;
    }
    this.refresh();
  }

  // ---- the talk step's tab (gateway.openTabOnTalk)

  // Open Claude Tab is offered while no Perch tab is open, the gateway is ready and no open is out or waiting
  offerTab() {
    const a = this.autoTab;
    return this.running('agents') && this.ctx('perch.gatewayReady') && !this.ctx('perch.sessionOpen') && !a.inFlight && !a.timer;
  }

  // A company installer's first run (the request file): the tab opens once the gateway is ready, whether or not Talk is
  // done or a tab opened before, and alongside other Perch tabs (Sean, 2026-11-27: "if it's first time, and if the ai
  // gateway's connection is already there, it should open a chat tab"). A refused key or no gateway: none.
  firstRun() {
    Object.assign(this.autoTab, { firstRun: true, settled: false, tries: 0 });
    this.refresh();
  }

  // Called with each refresh while the page is open: opens the tab when every condition holds (the header above)
  maybeOpenTab() {
    const a = this.autoTab;
    if (!this.autoTabOn() || !this.panel || a.inFlight || a.timer || a.settled) return;
    if (!a.firstRun && this.store.get(AUTO_TAB_KEY)) { a.settled = true; return; }
    // the gateway ready now: the claude step done by Not Now alone is not it
    if (!this.ctx('perch.gatewayReady') || !this.running('agents')) return;
    if (!a.firstRun && (this.done().agents || this.signals().agents)) return;
    a.inFlight = true;
    const panel = this.panel;
    this.autoOpen(panel).catch((err) => this.log(`Get started: the Claude tab could not be opened: ${errorMessage(err)}`));
  }

  async autoOpen(panel) {
    const a = this.autoTab;
    const run = (id, ...args) => this.vscode.commands.executeCommand(id, ...args);
    let result = 'failed';
    try {
      // a Perch tab open already (one the window brought back, one first start opened, one in the side bar): none opened
      const count = a.firstRun ? 0 : await run('perch.sessionCount');
      if (this.disposed || this.panel !== panel) return;
      if (typeof count === 'number' && count > 0) { a.settled = true; return; }
      // a first run with Talk already done opens the tab empty: "Hello" is for someone who hasn't talked to it yet
      const talked = this.done().agents || this.signals().agents;
      result = await (a.firstRun && talked ? run(OPEN_GATEWAY_TAB) : run(OPEN_GATEWAY_TAB, GREETING));
    } catch (err) {
      this.log(`Get started: the Claude tab could not be opened: ${errorMessage(err)}`);
      result = 'failed';
    } finally {
      a.inFlight = false;
    }
    if (this.disposed) return;
    if (TAB_OPEN.includes(result)) this.tabOpened();
    else if (this.panel === panel && a.tries < this.autoTabRetriesMs.length) {
      a.timer = setTimeout(() => { a.timer = null; this.refresh(); }, this.autoTabRetriesMs[a.tries++]);
      if (a.timer.unref) a.timer.unref();
    } else a.settled = true;   // tried enough for this window: Open Claude Tab stays
    this.refresh();
  }

  // Open Claude Tab: the same command, which shows a tab already open rather than opening another
  async openTabNow() {
    const result = await this.vscode.commands.executeCommand(OPEN_GATEWAY_TAB, GREETING);
    if (TAB_OPEN.includes(result)) this.tabOpened();
    this.refresh();
  }

  tabOpened() {
    this.autoTab.settled = true;
    this.autoTab.firstRun = false;
    this.stopAutoTabRetry();
    Promise.resolve(this.store.update(AUTO_TAB_KEY, true)).catch((err) => this.log(`Get started: could not record the Claude tab: ${errorMessage(err)}`));
  }

  stopAutoTabRetry() {
    const a = this.autoTab;
    clearTimeout(a.timer);
    a.timer = null;
    a.tries = 0;
  }

  // ---- Teams' device code, for the page's own sign-in

  readTeamsCode() {
    const gen = ++this.teamsCodeGen;
    if (!this.ctx('chirp.signInCodeWaiting') || !this.running('teams')) { this.teamsCode = null; this.stopTeamsHelper(); return; }
    Promise.resolve().then(() => this.vscode.commands.executeCommand('chirp.signInCode')).then((c) => {
      if (gen !== this.teamsCodeGen) return;
      const ok = c && typeof c.userCode === 'string' && c.userCode && typeof c.verificationUri === 'string';
      this.teamsCode = ok ? { userCode: c.userCode, verificationUri: c.verificationUri } : null;
      if (this.teamsHelper && (!this.teamsCode || this.teamsCode.userCode !== this.teamsHelper.userCode)) this.stopTeamsHelper();
      this.refresh();
    }, (err) => { if (gen === this.teamsCodeGen) { this.teamsCode = null; this.log(`Get started: the Teams code could not be read: ${errorMessage(err)}`); } });
  }

  /**
   * Copy code & open with the company's teams.codeCommand: the code is copied (to paste if the page asks for it), and
   * the program shows Microsoft's page, the page's URL its last argument and the code in its environment only. One at
   * a time: its window is open already for this code. If it can't be started or fails, the page opens in the browser,
   * as Teams' own Copy code & open does. Never the code in a log.
   */
  async openTeamsCodePage(c) {
    const { userCode, verificationUri } = this.teamsCode;
    await this.vscode.env.clipboard.writeText(userCode);
    if (this.teamsHelper && this.teamsHelper.userCode === userCode) return;
    this.stopTeamsHelper();
    const env = { ...process.env, ...companyEmailEnv(c, this.store.get(EMAIL_KEY)), [DEVICE_CODE_ENV]: userCode };
    const run = startCodeCommand([...c.teams.codeCommand, verificationUri], { env });
    const h = { userCode, stop: run.stop };
    this.teamsHelper = h;
    this.log("Get started: Teams: the company's program opens Microsoft's sign-in code page");
    // not awaited: the program runs while the person signs in
    run.done.then((r) => this.teamsHelperEnded(h, r, verificationUri)).catch(() => { /* logged or nothing to do */ });
  }

  async teamsHelperEnded(h, r, verificationUri) {
    if (this.teamsHelper === h) this.teamsHelper = null;
    if (r.stopped || r.code === 0 || r.code === 2) return;
    this.log(`Get started: Teams: the company's program for the code page ${r.error ? `could not be started (${r.error})` : `ended with ${r.signal || `code ${r.code}`}`}; Microsoft's page opens in the browser`);
    if (this.disposed || !this.teamsCode || this.teamsCode.userCode !== h.userCode) return;
    try { await this.vscode.env.openExternal(this.vscode.Uri.parse(verificationUri)); } catch (_) { /* no browser: the code is on the clipboard */ }
  }

  stopTeamsHelper() {
    const h = this.teamsHelper;
    this.teamsHelper = null;
    if (h) h.stop();
  }

  dispose() {
    this.disposed = true;
    this.stopTeamsHelper();
    this.stopAutoTabRetry();
    clearTimeout(this.keyPollTimer); this.keyPollTimer = null;
    for (const d of this.subs.splice(0)) d.dispose();
    if (this.panel) this.panel.dispose();
  }
}

module.exports = { GetStarted, VIEW_TYPE, STEP_IDS };
