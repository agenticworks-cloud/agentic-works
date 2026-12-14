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
// Once every step the user's choices call for has been done or Not Now'd (a part's steps while the user's own switch
// for it is on, whatever this workspace says and whether it started; the others while shown), the walkthrough is
// finished on this machine (finishedFile), for every app, profile and window here; from then on Agentic Works opens
// the page only when asked (Agentic Works: Get Started, an installer's request file), whatever a step's mark says
// later (Sean, 2026-12-13).
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { randomBytes } = require('node:crypto');
const { getStartedHtml } = require('./getStartedPage');
const { stepDetails } = require('./stepDetails');
const { companyEmail, EMAIL_KEY } = require('./company');
const { SignInActions } = require('./signInActions');
const { CONNECTION_KEYS } = require('./connections');
const { gitAddressLine } = require('./gitIdentity');

const VIEW_TYPE = 'agenticWorks.getStarted';
const DONE_KEY = 'agenticWorks.getStarted.done';
// a Claude tab was opened by itself for the talk step (gateway.openTabOnTalk): never again, after a reload too
const AUTO_TAB_KEY = 'agenticWorks.getStarted.autoTabOpened';
// a failed open is tried again after these waits, while the page stays open
const AUTO_TAB_RETRIES_MS = [1000, 3000, 10000];
// The walkthrough finished on this machine: every step the user's choices call for (leftForUser) done or Not Now'd
// once, in any app or profile here (a VS Code of its own, the user's own VS Code, VS Code for the web, whose
// extensions run here too), which globalState, kept per app and profile and in the browser for the web, can't say.
// The file being there is the record; nothing removes it. A connection lost later, a refused key among them, is the
// Connections page's to show (Sean, 2026-12-13: "after installation is done with first walk though, the walkthrough
// page should not show up ever, right? if a connection is broken, it should be connections page"). Beside the
// installer's request file; under the tests, none unless a test names one.
function finishedFile(env = process.env, home = os.homedir()) {
  if (env.AGENTIC_WORKS_GET_STARTED_FINISHED) return env.AGENTIC_WORKS_GET_STARTED_FINISHED;
  return env.AGENTIC_WORKS_TEST_HARNESS_STRICT_GH ? null : path.join(home, '.config', 'agentic-works', 'get-started-finished');
}
// an earlier build's record of the steps was looked at for a walkthrough finished (carryOver), once per app and profile
const CARRIED_KEY = 'agenticWorks.getStarted.carriedOver';
// what git was last set for from the saved address (src/gitIdentity.js): the address and the company's organizations,
// in lower case and sorted, as one string; at a start, git is set again only when they aren't these
const GIT_APPLIED_KEY = 'agenticWorks.email.gitApplied';
const gitApplied = (address, orgs) => [address, ...orgs.map((o) => o.toLowerCase()).sort()].join(' ');
const OPEN_GATEWAY_TAB = 'agenticWorks.newClaudeGatewayTab';
const TAB_OPEN = ['opened', 'revealed'];   // perch.openGatewayTab's answers when a tab is there
// the pack new chats get, as the details name it (a test holds these to PACKS in parts/agents/src/skillPacks.js)
const SKILL_PACK_LABELS = { tstack: 'tstack', pstack: 'pstack', superpowers: 'Superpowers', trivialpowers: 'Trivialpowers', none: 'no skill pack' };
const ORDER_COMPANY = ['github', 'email', 'claude', 'agents', 'skillPack', 'tools', 'teams', 'jira', 'secrets', 'codebase', 'parts'];
const ORDER_AGENTIC_WORKS = ['claude', 'agents', 'skillPack', 'teams', 'jira', 'github', 'secrets', 'codebase', 'parts'];
const STEP_IDS = [...new Set([...ORDER_COMPANY, ...ORDER_AGENTIC_WORKS])];
const NAMES = {
  github: 'Sign in to GitHub', agents: 'Talk to Claude or Codex', skillPack: 'Agentic Development Skill Pack', teams: 'Sign in to Teams', jira: 'Connect Jira and Confluence',
  secrets: 'Check messages for secrets', codebase: 'Search your code by meaning', parts: 'Choose your parts',
};
// the part a step belongs to: shown while that part is on and not failed
const PART_OF = { github: 'pullRequests', claude: 'agents', agents: 'agents', skillPack: 'agents', secrets: 'agents', codebase: 'agents', teams: 'teams', jira: 'jira' };
// a step done on the page shows its part's view in the side bar: [part, view container]; the walkthrough done, Repos
const VIEW_OF = { github: ['repos', 'gannet'], claude: ['agents', 'perch'], agents: ['agents', 'perch'], skillPack: ['agents', 'perch'], teams: ['teams', 'chirp'], jira: ['jira', 'jay'] };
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
const WAIT_BROWSER = 'Finish signing in in your browser.';
const WAIT_CLAUDE = 'Signing in to Claude in the terminal…';
// the company's key helper is running (Get a key, with gateway.keyCommand): in the Agents part, which keeps the key
const waitKey = (name) => `Getting your ${name} key…`;
// the helper's last line, as a sentence after it: what it is doing (signing in, a window open)
const asSentence = (line) => { const t = str(line).trim(); return t ? t[0].toUpperCase() + t.slice(1) + (/[.!?…]$/.test(t) ? '' : '.') : ''; };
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
    // the walkthrough's finished record (finishedFile): where; seen there, or written, in this window; a write tried
    this.finishedAt = finishedFile();
    this.finishedSeen = false;
    this.finishedTried = false;
    // part switches on the page whose setting is still being written (partsChosen)
    this.switching = 0;
    // the talk step's tab (gateway.openTabOnTalk): an open out, a retry's timer, how many tried, done for this window
    this.autoTab = { inFlight: false, timer: null, tries: 0, settled: false, firstRun: false };
    this.autoTabRetriesMs = AUTO_TAB_RETRIES_MS;   // a test makes them short
    // the GitHub, Claude, Teams and Jira controls' host half (src/signInActions.js)
    this.signIn = new SignInActions({ agenticWorks, vscode, post: (m) => this.post(m), onChange: () => this.refresh(), log,
      ghLogins: () => this.ghLogins() });
    this.subs = [];
    // the parts' change signals are the Connections page's: each part's poll would draw this page again
    if (agenticWorks.contexts) this.subs.push(agenticWorks.contexts.onChange((key) => {
      if (CONNECTION_KEYS.includes(key)) return;
      this.signIn.contextChanged(key);
      this.refresh();
    }));
    this.subs.push(vscode.workspace.onDidChangeConfiguration((e) => {
      if (WATCHED_SETTINGS.some((k) => e.affectsConfiguration(k))) this.refresh();
    }));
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
    this.signIn.readLogins();
    return panel;
  }

  reveal() { if (this.panel) this.panel.reveal(); }

  // ---- state

  company() { const c = this.agenticWorks.company; return c && c.ok ? c.company : null; }

  // a part is "on" while its switch is on and it has not failed
  on(id) { return this.agenticWorks.parts.has(id) && this.agenticWorks.isEnabled(id) && !this.agenticWorks.entry(id).failed; }
  // switched on in the user's settings, whatever this workspace's say, and failed to start or not: the walkthrough's
  // finish is the user's parts', not this window's
  onForUser(id) {
    if (!this.agenticWorks.parts.has(id)) return false;
    const at = this.vscode.workspace.getConfiguration('agenticWorks').inspect(`${id}.enabled`) || {};
    return (at.globalValue ?? at.defaultValue ?? true) !== false;
  }

  // a part has started (its commands are registered): a key or token is sent to its command only then, so it never
  // leaves the extension host for a command that isn't there yet
  running(id) { return this.agenticWorks.parts.has(id) && this.agenticWorks.state(id) === 'on'; }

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
      skillPack: ctx('perch.skillPackChosen'),
      tools: !!(tools && tools.allConnected()),
      teams: ctx('chirp.signedIn'),
      jira: ctx('jay.signedIn'),
      codebase: this.vscode.workspace.getConfiguration('agents').inspect('codebaseIndex.enabled')?.globalValue === true,
      email: !!this.email(),
      parts: false,
    };
  }

  done() { return { ...(this.store.get(DONE_KEY) || {}) }; }

  markDone(...ids) { return this.mark(ids, true); }

  // `finish`: a step newly done or Not Now'd looks for the walkthrough's finish (noteFinished); not the page's part
  // switch, whose part is about to show or hide its steps, or to be put back by a refused stop
  mark(ids, finish) {
    const done = this.done();
    const fresh = ids.filter((id) => !done[id]);
    if (!fresh.length) return done;
    for (const id of fresh) done[id] = true;
    Promise.resolve(this.store.update(DONE_KEY, done)).catch((err) => this.log(`Get started: could not record a step: ${errorMessage(err)}`));
    if (this.panel && this.watching) this.showViewFor(fresh, done);
    if (finish) this.noteFinished(done);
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

  // The Agents part's word that the gateway refuses the saved key (src/signInActions.js)
  refusal() { return this.signIn.refusal(); }

  // A refused key undoes the Connect step and the record that the talk step's tab opened, so that a working key takes the
  // user through Connect again, and someone who has not talked to the gateway yet gets the tab opening by itself as for
  // someone new (Sean, 2026-11-27). Talk stays done once done: it is there to help people on board, and whether the
  // gateway answers now is the Connections page's to show (Sean, 2026-12-12: "if we lose connection to the gateway or not
  // should not un-check it")
  forgetGatewaySteps() {
    if (!this.refusal()) return;
    const done = this.done();
    if (done.claude) {
      delete done.claude;
      Promise.resolve(this.store.update(DONE_KEY, done)).catch((err) => this.log(`Get started: could not record a step: ${errorMessage(err)}`));
    }
    if (this.store.get(AUTO_TAB_KEY)) {
      Promise.resolve(this.store.update(AUTO_TAB_KEY, undefined)).catch((err) => this.log(`Get started: could not record the Claude tab: ${errorMessage(err)}`));
    }
    Object.assign(this.autoTab, { settled: false, tries: 0 });
  }

  // Every step whose signal is true is recorded done; done is cleared only for Connect's gateway step, by a refused key
  noteDone() {
    this.forgetGatewaySteps();
    const s = this.signals();
    return this.markDone(...Object.keys(s).filter((id) => s[id]));
  }

  // the walkthrough finished on this machine, by this window or any other (finishedFile)
  finished() {
    if (!this.finishedSeen && this.finishedAt) this.finishedSeen = fs.existsSync(this.finishedAt);
    return this.finishedSeen;
  }

  // The walkthrough's finish, looked for when a step is newly done or Not Now'd (mark), when Choose your parts is
  // finished (partsChosen) and at a start (finishedAtStart); not when a refresh only hid steps, a part switched off for
  // a moment or for good (one left off finishes it at Done or the next start)
  noteFinished(done) { if (!this.leftForUser(done).length) this.recordFinished(); }

  // the steps left in `done` for the record: as shown, but with each part as the user switched it (onForUser), so that
  // a part that failed to start, or that this workspace switches off, still has its steps counted, and one only this
  // workspace switches on has none
  leftForUser(done) {
    return (this.company() ? ORDER_COMPANY : ORDER_AGENTIC_WORKS)
      .filter((id) => !done[id] && (PART_OF[id] ? this.onForUser(PART_OF[id]) : this.shown(id)));
  }

  // Done or All settings: Choose your parts is done, and the finish looked for even when a switch did the step, as the
  // user has chosen; not while a switch's setting is still being written (`switching`), its part about to show or hide
  // its steps
  partsChosen() {
    const done = this.mark(['parts'], false);
    if (!this.switching) this.noteFinished(done);
  }

  // At a start (Agentic Works' firstStart): an earlier build's record looked at (carryOver), then the finish looked
  // for; whether the walkthrough is finished on this machine
  finishedAtStart() {
    this.carryOver();
    this.noteFinished(this.noteDone());
    return this.finished();
  }

  // No step left: the walkthrough's finished record is written, once. Not while the company file is there but not
  // valid, its steps unknown (a file that isn't there is no company). A write that fails is logged, and tried again at
  // the next start.
  recordFinished() {
    if (!this.finishedAt || this.finishedTried || this.finished()) return;
    const c = this.agenticWorks.company;
    if (c && !c.ok && !c.missing) return;
    this.finishedTried = true;
    const tmp = `${this.finishedAt}.${process.pid}.${randomBytes(4).toString('hex')}`;
    try {
      fs.mkdirSync(path.dirname(this.finishedAt), { recursive: true });
      fs.writeFileSync(tmp, `${JSON.stringify({ finished: new Date().toISOString() })}\n`);
      fs.renameSync(tmp, this.finishedAt);
      this.finishedSeen = true;
    } catch (err) {
      try { fs.rmSync(tmp, { force: true }); } catch { /* a folder that can't be read: nothing was left in it */ }
      this.log(`Get started: could not record the walkthrough finished: ${errorMessage(err)}`);
    }
  }

  // An earlier build's record, at its first start on this build (CARRIED_KEY): every step the user's parts call for
  // (leftForUser) done or Not Now'd but Connect Claude and Talk, the two marks a refused gateway key erased (Talk's
  // until 1.1.40), is a walkthrough finished (Sean's VS Code of its own, 2026-12-13: Get started at every reload, its
  // Talk mark gone). Looked at once, so a record this build started is finished only by finishing: at its own first
  // start, Choose your parts is never done (only the page marks it). Once means once it has an answer, finished or a
  // record that doesn't count: one that counts but couldn't be recorded (a company file not valid, the file refused)
  // is looked at again at the next start.
  carryOver() {
    if (this.store.get(CARRIED_KEY)) return;
    const counts = !this.leftForUser({ ...this.noteDone(), claude: true, agents: true }).length;
    if (counts) this.recordFinished();
    if (counts && !this.finished()) return;
    Promise.resolve(this.store.update(CARRIED_KEY, true))
      .catch((err) => this.log(`Get started: could not record that its earlier steps were looked at: ${errorMessage(err)}`));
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

  // the steps shown and neither done nor Not Now'd in `done`
  left(done) { return (this.company() ? ORDER_COMPANY : ORDER_AGENTIC_WORKS).filter((id) => this.shown(id) && !done[id]); }

  // a step left: Agentic Works reopens the page at each start until there is none, while the walkthrough isn't finished
  // on this machine (finished(), which its first start looks at before this)
  unfinished() { return this.left(this.noteDone()).length > 0; }

  state() {
    const c = this.company();
    const done = this.noteDone();
    const signIn = this.signIn.state();   // the GitHub, Claude, Teams and Jira controls' state (clears a Teams wait once signed in)
    const names = {
      ...NAMES,
      email: (c && c.steps.email) || 'Your email',
      claude: (c && c.steps.gateway) || 'Connect Claude',
      tools: (c && c.steps.tools) || 'Connect your tools',
      agents: (c && c.steps.talk) || NAMES.agents,
    };
    const gwName = (c && c.gateway && c.gateway.name) || '';
    const autoTab = this.autoTabOn();
    const gh = this.agenticWorks.github ? this.agenticWorks.github.flow.state : null;
    const waiting = { github: gh ? WAIT_GITHUB[gh.phase] || '' : '', teams: this.signIn.waiting('teams') ? WAIT_BROWSER : '',
      claude: this.signIn.waiting('claude') ? WAIT_CLAUDE : this.signIn.waiting('key') && gwName ? [waitKey(gwName), asSentence(this.signIn.keyProgress)].filter(Boolean).join(' ') : '' };
    // the details in the company file's words; the gateway step's are the company gateway's while one is named
    const words = { gateway: gwName, title: str(c && c.title), skillPack: (c && c.skillPack && SKILL_PACK_LABELS[c.skillPack.default]) || '' };
    const steps = (c ? ORDER_COMPANY : ORDER_AGENTIC_WORKS).filter((id) => this.shown(id))
      .map((id) => ({ id, name: names[id], done: !!done[id], waiting: waiting[id] || '',
        details: stepDetails(id, { companyGateway: !!gwName, autoTab, words, note: c && c.notes ? c.notes[id] : '' }) }));
    return {
      title: `Get started with ${(c && c.title) || 'Agentic Works'}`,
      steps,
      email: c && c.email ? { domain: c.email.domain, example: c.email.example, value: this.email() } : null,
      ...signIn,
      agents: { autoTab, openTab: autoTab && this.offerTab() },
      secretCheck: this.secretCheck(),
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
    // the sign-in controls' messages are answered there, the reply going to the page they came from
    if (await this.signIn.handle(m, (r) => this.post(r, panel))) return;
    try {
      switch (m.type) {
        case 'ready':
          this.post({ type: 'state', state: this.state() }, panel);
          if (panel === this.panel) this.watching = true;
          if (this.agenticWorks.hasTools()) this.post({ type: 'rows', rows: this.agenticWorks.toolsNow().rows() }, panel);
          break;
        case 'newTab': if (NEW_TAB[m.kind]) await run(NEW_TAB[m.kind], GREETING); break;
        case 'chooseSkillPack': await run('perch.chooseSkillPack'); break;   // the list of packs; a pick ticks the step by its context
        case 'openTab': if (this.autoTabOn() && this.running('agents')) await this.openTabNow(); break;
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
          if ((m.step === 'email' || m.step === 'secrets' || m.step === 'skillPack') && this.shown(m.step)) {
            this.markDone(m.step); this.refresh();
            // the walkthrough's skill pack step is done by that context, as a pick sets it (note 116): Not Now leaves Trivialpowers
            if (m.step === 'skillPack') await Promise.resolve().then(() => run('setContext', 'perch.skillPackChosen', true)).catch(() => { /* an older VS Code */ });
            break;
          }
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
        case 'partsDone': this.partsChosen(); this.refresh(); break;
        case 'openSettings':
          this.partsChosen();
          this.refresh();
          await run('agenticWorks.openSettings');
          break;
        case 'part': {
          if (!this.agenticWorks.parts.has(m.id) || typeof m.on !== 'boolean') break;
          this.mark(['parts'], false);   // not the finish: the part is about to show or hide its steps
          const T = this.vscode.ConfigurationTarget;
          // the configuration change starts or stops the part (and refreshes the page); a refused stop puts it back
          this.switching += 1;
          try {
            await this.vscode.workspace.getConfiguration('agenticWorks').update(`${m.id}.enabled`, m.on, T.Global);
            await this.agenticWorks.entry(m.id).queue;   // the start or stop it set off, a refused stop's putting back too
          } finally {
            this.switching -= 1;
          }
          break;
        }
        case 'tool':
          if (m.message && typeof m.message === 'object') await this.agenticWorks.onToolsMessage(m.message, { reveal: () => this.reveal() });
          break;
        default: break;
      }
    } catch (err) {
      this.log(`Get started: ${m.type}: ${errorMessage(err)}`);
    }
  }

  // How GitHub's sign-in went, from Agentic Works, whoever started it (see src/signInActions.js)
  githubDone(r) { this.signIn.githubDone(r); }

  // how often, while a key is being fetched, Agents is asked what its helper is doing
  get keyPollMs() { return this.signIn.keyPollMs; }
  set keyPollMs(ms) { this.signIn.keyPollMs = ms; }
  pollKey() { return this.signIn.pollKey(); }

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

  dispose() {
    this.disposed = true;
    this.signIn.dispose();
    this.stopAutoTabRetry();
    for (const d of this.subs.splice(0)) d.dispose();
    if (this.panel) this.panel.dispose();
  }
}

module.exports = { GetStarted, VIEW_TYPE, STEP_IDS, finishedFile };
