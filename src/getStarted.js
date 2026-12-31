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
// With the company file's gateway.openTabOnTalk, a company installer's first run (its request file: firstRun) opens a
// Claude tab by itself, empty, beside the page (agenticWorks.openFirstTab), on the profile new tabs start on: once the
// Agents part says that profile can run (perch.newTabReady now, not a Not Now: the company's sign-in profile once
// signed in, the gateway's once ready; note 821), while this page is open and the Agents part running, alongside any
// other Perch tab. One open at a time, one tab a first run; a failed open is tried again a few times while the page is
// open. The talk step it was named for is gone, and with it the tab outside a first run, Open Claude Tab, New Claude
// Tab and New Codex Tab, and the "Hello" typed in (Sean, 2026-12-18: "during walk through, we let the user say hello,
// let's get rid of this step"; the first run's tab: "open by itself just empty").
// The Teams step's own sign-in is started in place ({ inPlace: true }): the device code (chirp.signInCode, read
// while chirp.signInCodeWaiting) shows in the step with Copy code & open (chirp.copyCode) and Cancel
// (chirp.cancelSignIn), and is never logged.
// With the company file's email section (0.5.7), the email step, the first, asks for the user's address on the
// company's domain (emailSave), kept in globalState EMAIL_KEY, which Agentic Works' parts share: the Agents part gives it to
// the gateway's key helper and Connect Your Tools to its sign-in commands, in the environment variable email.env. It
// fills the Jira form's email too. It is never logged. Not Now ticks the step with nothing saved. With the email
// section's gitOrgs, each save also has git commit as the address in those organizations' repos (src/gitIdentity.js),
// and the page shows a line saying what git does with it; an address saved before that gets git set once, at a start
// (applySavedGitAddress). Each save is told to the Agents part too (perch.companyEmailSaved): the company's sign-in
// profile signs in as the address (note 821).
// With the company file's signIn (note 821), the sign-in step after the email signs in the company's sign-in profile
// through the Agents part (perch.companySignIn, quiet: the step says its own line). While it waits, the step says so
// and where its page opened (perch.companySignInOpened); then the answer's line, a refusal's with Sign In in a Private
// Window when offered. It is ticked once that profile is signed in (perch.companySignedIn), or with Not Now.
// With VS Code in a browser its page ends with a code (note 230, "A sign-in in a browser window"), which the step asks
// for while the Agents part says so (perch.companySignInCode): the code, the page's link and Cancel go there
// (perch.companySignIn.request), and the code is never logged. In the VS Code app nothing asks for one.
// Each of the company's tools (its file's mcpServers) is a step of its own, `tool:` and its id, in the file's order:
// its row (src/toolsRows.js), its details, its Not Now, ticked once that row is connected. Until 2026-12-24 one step,
// `tools`, held them all, done with the last of them (Sean: "having ... tools group and child steps in there is
// confusing and we would make them independent steps"); `tools` is still what stands for them in the order below, in
// stepsOff, in the company file's notes and in the details' files. A tool whose sign-in Teams or Jira uses too (their
// signIn.tokenFile is the file it writes) stands for that part's step, which isn't shown (signedInBy).
// Once every step the user's choices call for has been done or Not Now'd (a part's steps while the user's own switch
// for it is on, whatever this workspace says and whether it started; the others while shown), the walkthrough is
// finished on this machine (finishedFile), for every app, profile and window here; from then on Agentic Works opens
// the page only when asked (Agentic Works: Get Started, an installer's request file), whatever a step's mark says
// later (Sean, 2026-12-13). "I'm done for now", under the steps, records it finished with steps left (doneForNow).
// That link, and Done in Choose your parts, open a chat beside the page when the window has none (openChatIfNone).
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { randomBytes } = require('node:crypto');
const { getStartedHtml } = require('./getStartedPage');
const { stepDetails } = require('./stepDetails');
const { companyEmail, EMAIL_KEY } = require('./company');
const { SignInActions } = require('./signInActions');
const { WAIT_GITHUB } = require('./githubSignIn');
const { CONNECTION_KEYS, stepsOff } = require('./connections');
const { gitAddressLine } = require('./gitIdentity');

const VIEW_TYPE = 'agenticWorks.getStarted';
const DONE_KEY = 'agenticWorks.getStarted.done';
// a first run's tab that failed to open is tried again after these waits, while the page stays open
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
const OPEN_FIRST_TAB = 'agenticWorks.openFirstTab';
const TAB_OPEN = ['opened', 'revealed'];   // perch.openFirstTab's answers when a tab is there
const OPEN_TAB_IF_NONE = 'perch.openTabIfNone';
// the pack new chats get, as the details name it (a test holds these to PACKS in parts/agents/src/skillPacks.js)
const SKILL_PACK_LABELS = { tstack: 'tstack', pstack: 'pstack', superpowers: 'Superpowers', trivialpowers: 'Trivialpowers', none: 'no skill pack' };
// the company's: the email first, as the company's sign-in profile signs in with it (note 821)
// No secret check step (Sean, 2026-12-21: "remove the turn on secret step, by default turn off"): the Agents part's
// secret check is off unless turned on in settings or by its commands.
const ORDER_COMPANY = ['email', 'companySignIn', 'claude', 'github', 'skillPack', 'tools', 'teams', 'jira', 'codebase',
  'parts'];
const ORDER_AGENTIC_WORKS = ['claude', 'skillPack', 'teams', 'jira', 'github', 'codebase', 'parts'];
const STEP_IDS = [...new Set([...ORDER_COMPANY, ...ORDER_AGENTIC_WORKS])];
// a company tool's step: this, then its id in the company file; and the tool of a step's id, '' for any other step
const TOOL = 'tool:';
const toolOf = (id) => (typeof id === 'string' && id.startsWith(TOOL) ? id.slice(TOOL.length) : '');
const NAMES = {
  github: 'Sign in to GitHub', skillPack: 'Agentic Development Skill Pack', teams: 'Sign in to Teams', jira: 'Connect Jira and Confluence',
  codebase: 'Search your code by meaning', parts: 'Choose your parts',
};
// the part a step belongs to: shown while that part is on and not failed
const PART_OF = { github: 'pullRequests', companySignIn: 'agents', claude: 'agents', skillPack: 'agents',
  codebase: 'agents', teams: 'teams', jira: 'jira' };
// a step done on the page shows its part's view in the side bar: [part, view container]; the walkthrough done, Repos
const VIEW_OF = { github: ['repos', 'gannet'], companySignIn: ['agents', 'perch'], claude: ['agents', 'perch'],
  skillPack: ['agents', 'perch'], teams: ['teams', 'chirp'], jira: ['jira', 'jay'] };
const FINISHED_VIEW = ['repos', 'gannet'];
const NOT_NOW = { companySignIn: 'agenticWorks.companySignInNotNow', claude: 'agenticWorks.connectClaudeNotNow',
  codebase: 'agenticWorks.codebaseSearchNotNow' };
const WAIT_BROWSER = 'Finish signing in in your browser.';
const WAIT_CLAUDE = 'Signing in to Claude in the terminal…';
const WAIT_CLAUDE_CODE = 'Signing in to Claude…';   // one whose page ends with a code (takesCode): in no terminal
// the company's key helper is running (Get a key, with gateway.keyCommand): in the Agents part, which keeps the key
const waitKey = (name) => `Getting your ${name} key…`;
// the company's sign-in step (note 821): perch.companySignIn is out, its page opened `where` when the Agents part says
const waitSignIn = (name, where) => `Signing in to ${name}…${where ? ` The page opened in ${where}.` : ''}`;
// perch.companySignIn's answers, by the profile's name, as the step's line: an answer's own text (a refusal's; in a
// browser window, where another one waits), these, or SIGN_IN_FAILED; none for a sign-in its person cancelled
const SIGN_IN_LINES = {
  noEmail: (name) => `Save your email in the step above first: ${name} signs in with it.`,
  closed: () => 'The sign-in window was closed. Press Sign In to try again.',
  busy: () => 'Another sign-in is waiting, in the Claude login terminal. Finish it or close it, then press Sign In again.',
  gone: (name) => `${name} isn't set up on this machine, so it can't sign in here. Press Not Now to go on.`,
};
const SIGN_IN_FAILED = "The sign-in didn't finish. Press Sign In to try again.";
// the helper's last line, as a sentence after it: what it is doing (signing in, a window open)
const asSentence = (line) => { const t = str(line).trim(); return t ? t[0].toUpperCase() + t.slice(1) + (/[.!?…]$/.test(t) ? '' : '.') : ''; };
// a configuration change of these refreshes the page
const WATCHED_SETTINGS = ['agenticWorks', 'agents.codebaseIndex.enabled', 'jira', 'teams.signIn.tokenFile'];

const errorMessage = (e) => (e && e.message) || String(e);
const str = (v) => (typeof v === 'string' ? v : '');

class GetStarted {
  // `agenticWorks`: Agentic Works (src/extension.js); `store`: its globalState; `gitAddress`: src/gitIdentity.js's
  // setCompanyGitAddress (a fake in tests)
  constructor({ agenticWorks, vscode, store, log, gitAddress }) {
    this.agenticWorks = agenticWorks;
    this.vscode = vscode;
    this.store = store;
    this.gitAddress = gitAddress;
    this.log = log;
    this.panel = null;
    // the walkthrough's finished record (finishedFile): where; seen there, or written, in this window; a write tried
    this.finishedAt = finishedFile();
    this.finishedSeen = false;
    this.finishedTried = false;
    // part switches on the page that are under way, each until its part has started or stopped (partsChosen,
    // openChatIfNone)
    this.switching = new Set();
    // the side bar's view for the step last done, until it shows and the page has the keyboard back (showViewFor)
    this.viewShown = Promise.resolve();
    // a first run's tab (gateway.openTabOnTalk): an open out, a retry's timer, how many tried, done for this window,
    // and whether a first run asks for one
    this.autoTab = { inFlight: false, timer: null, tries: 0, settled: false, firstRun: false };
    this.autoTabRetriesMs = AUTO_TAB_RETRIES_MS;   // a test makes them short
    // the company's sign-in step (companySignIn): its Sign In out, and the last answer's line and private window offer
    this.companySignInStep = { waiting: false, text: '', privateOffered: false };
    // the page has said it is ready (its first state is there to open a step in), and a step asked for before (open)
    this.pageReady = false;
    this.stepAsked = '';
    // the GitHub, Claude, Teams and Jira controls' host half (src/signInActions.js)
    this.signIn = new SignInActions({ agenticWorks, vscode, post: (m) => this.post(m), onChange: () => this.refresh(), log });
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

  // `step`: a step's id for the page to open at (the Agents part's Open Get Started, from its warning that no company
  // email is saved, asks for the email step; note 821)
  open({ step } = {}) {
    if (this.panel) {
      this.panel.reveal();
      this.openStep(step);
      return this.panel;
    }
    const vscode = this.vscode;
    const panel = vscode.window.createWebviewPanel(VIEW_TYPE, 'Get started', vscode.ViewColumn.Active,
      { enableScripts: true, retainContextWhenHidden: true, localResourceRoots: [] });
    this.panel = panel;
    this.watching = false;
    this.pageReady = false;
    this.stepAsked = '';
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
    this.openStep(step);
    return panel;
  }

  // the page opens a step: at once when it is ready, else once it is (onMessage's ready), after its first state
  openStep(step) {
    if (typeof step !== 'string' || !step) return;
    if (this.pageReady) this.post({ type: 'openStep', step });
    else this.stepAsked = step;
  }

  reveal() { if (this.panel) this.panel.reveal(); }

  // At a click on the page that opens another tab. VS Code looks only every quarter of a second which page has the
  // keyboard: just after a click that came from another editor group, the tab would open by that one, not by the page.
  toFront() { if (this.panel && !this.panel.active) this.reveal(); }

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
  // a context that holds text ('' while it holds none)
  ctxText(k) { return str(this.agenticWorks.contexts && this.agenticWorks.contexts.get(k)); }

  // the company file's gateway.openTabOnTalk: a first run's Claude tab opens by itself
  autoTabOn() { const c = this.company(); return !!(c && c.gateway && c.gateway.openTabOnTalk); }

  // the company file names a sign-in profile (signIn, note 821): the sign-in step is shown, with the Agents part on
  hasSignIn() { const c = this.company(); return !!(c && c.signIn); }

  // the steps there can be, in order: the company's tools where `tools` stands
  order() {
    const c = this.company();
    return c ? ORDER_COMPANY.flatMap((id) => (id === 'tools' ? c.mcpServers.map((s) => TOOL + s.id) : [id])) : ORDER_AGENTIC_WORKS;
  }

  // the tool whose step stands for Teams' or Jira's, its sign-in being that part's too; '' for none, or while the
  // company's short list leaves the tools' steps out
  signedInBy(id) { return (id === 'teams' || id === 'jira') && !stepsOff(this.vscode).includes('tools') ? this.signIn.rowFor(id) : ''; }
  // and the parts, of those on, that a tool's step stands for
  partsOf(tool) { return ['teams', 'jira'].filter((id) => this.on(id) && this.signedInBy(id) === tool); }

  // Each step's signal now
  signals() {
    const ctx = (k) => this.ctx(k);
    const c = this.company();
    const tools = this.agenticWorks.tools;
    return {
      github: ctx('kestrel.signedIn'),
      companySignIn: ctx('perch.companySignedIn'),
      claude: c && c.gateway ? ctx('perch.gatewayReady') : ctx('perch.claudeConnected'),
      skillPack: ctx('perch.skillPackChosen'),
      ...Object.fromEntries((tools ? tools.rows() : []).map((r) => [TOOL + r.id, r.state === 'connected'])),
      teams: ctx('chirp.signedIn'),
      jira: ctx('jay.signedIn'),
      codebase: this.vscode.workspace.getConfiguration('agents').inspect('codebaseIndex.enabled')?.globalValue === true,
      email: !!this.email(),
      parts: false,
    };
  }

  done() { return { ...(this.store.get(DONE_KEY) || {}) }; }
  keepDone(done) {
    Promise.resolve(this.store.update(DONE_KEY, done)).catch((err) => this.log(`Get started: could not record a step: ${errorMessage(err)}`));
  }

  markDone(...ids) { return this.mark(ids, true); }

  // `finish`: a step newly done or Not Now'd looks for the walkthrough's finish (noteFinished); not the page's part
  // switch, whose part is about to show or hide its steps, or to be put back by a refused stop. `show`: the side bar
  // shows a done one's view (showViewFor)
  mark(ids, finish, show = true) {
    const done = this.done();
    const fresh = ids.filter((id) => !done[id]);
    if (!fresh.length) return done;
    for (const id of fresh) done[id] = true;
    this.keepDone(done);
    if (show && this.panel && this.watching) this.showViewFor(fresh, done);
    if (finish) this.noteFinished(done);
    return done;
  }

  // Only for steps done while the page is open, after it first showed (those done before switch nothing), and really
  // done (not Not Now'd): the side bar shows the first one's view (a tool's step, that of the part it signs in), or
  // Repos once no step is left; then the page takes the keyboard back. A step the page hasn't shows nothing: Teams'
  // own signal, where a tool's step stands for Teams'.
  showViewFor(fresh, done) {
    const seen = fresh.filter((id) => this.shown(id));
    if (!seen.length) return;
    const viewOf = (id) => VIEW_OF[toolOf(id) ? this.partsOf(toolOf(id))[0] : id];
    const really = this.signals();   // done, not Not Now'd
    const id = this.order().find((x) => seen.includes(x) && really[x] && viewOf(x) && this.on(viewOf(x)[0]));
    const view = !this.left(done).length && this.on(FINISHED_VIEW[0]) ? FINISHED_VIEW : id ? viewOf(id) : null;
    if (!view) return;
    const panel = this.panel;
    this.viewShown = Promise.resolve(this.vscode.commands.executeCommand(`workbench.view.extension.${view[1]}`))
      .then(() => { if (this.panel === panel) panel.reveal(panel.viewColumn, false); })
      .catch((err) => this.log(`Get started: could not show the ${view[0]} view: ${errorMessage(err)}`));
  }

  // The Agents part's word that the gateway refuses the saved key (src/signInActions.js)
  refusal() { return this.signIn.refusal(); }

  // A refused key undoes the Connect step, so that a working key takes the user through it again (Sean, 2026-11-27)
  forgetGatewaySteps() {
    if (!this.refusal()) return;
    const done = this.done();
    if (!done.claude) return;
    delete done.claude;
    this.keepDone(done);
  }

  // The record of a build with one step for all the tools has one mark for them, `tools`: each tool's step takes it,
  // once. Not a tool whose step now stands for Teams' or Jira's too, while that one, called for by the user's switch,
  // was neither done nor put aside. The mark waits while there is no valid company file to say which tools.
  splitToolsMark() {
    const done = this.done();
    const c = this.company();
    if (!done.tools || !c) return;
    delete done.tools;
    const left = ['teams', 'jira'].filter((id) => this.onForUser(id) && !done[id]).map((id) => this.signedInBy(id));
    for (const s of c.mcpServers) if (!left.includes(s.id)) done[TOOL + s.id] = true;
    this.keepDone(done);
  }

  // Every step whose signal is true is recorded done; done is cleared only for Connect's gateway step, by a refused key.
  // With another tab in front, as after a sign-in from the chat beside the page (openChatIfNone), it is only ticked:
  // the page would take the keyboard from what is being typed there
  noteDone() {
    this.forgetGatewaySteps();
    this.splitToolsMark();
    const s = this.signals();
    return this.mark(Object.keys(s).filter((id) => s[id]), true, !!this.panel && this.panel.active);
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
    return this.order().filter((id) => !done[id] && this.offered(id) && (!PART_OF[id] || this.onForUser(PART_OF[id])));
  }

  // Done or All settings: Choose your parts is done, and the finish looked for even when a switch did the step, as the
  // user has chosen; not while a switch's setting is still being written (`switching`), its part about to show or hide
  // its steps
  partsChosen() {
    const done = this.mark(['parts'], false);
    if (!this.switching.size) this.noteFinished(done);
  }

  // After Done, or "I'm done for now", with no chat open in the window: one opens, empty, beside the page (Sean,
  // 2026-12-29: "when one of those 2 links are clicked, if there's no chat tab at all, open one"). Whether one is open,
  // and which kind opens, is the Agents part's to say (perch.openTabIfNone); that part off, none does. It waits for the
  // view that Done shows, or the page would take the keyboard from the chat, and for the part switches under way.
  async openChatIfNone() {
    try {
      await this.viewShown;
      await Promise.allSettled(this.switching);
      if (this.running('agents')) await this.vscode.commands.executeCommand(OPEN_TAB_IF_NONE);
    } catch (err) {
      this.log(`Get started: a chat could not be opened: ${errorMessage(err)}`);
    }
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
  // the next start. `asked`: the user is done for now (doneForNow), whatever the steps are, or an earlier write did.
  recordFinished({ asked = false } = {}) {
    if (!this.finishedAt || this.finished()) return;
    const c = this.agenticWorks.company;
    if (!asked && (this.finishedTried || (c && !c.ok && !c.missing))) return;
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
  // (leftForUser) done or Not Now'd but Connect Claude, the mark a refused gateway key erases, is a walkthrough finished
  // (Sean's VS Code of its own, 2026-12-13: Get started at every reload, its Talk mark gone, which a refused key erased
  // until 1.1.40; the talk step itself is gone since 2026-12-18). The company's sign-in step counts as done too: a
  // record from before it never had it, and its profile shows up signed out in the tabs' lists and on the Connections
  // page instead (note 821). Looked at once, so a record this build started is finished only by finishing: at its own
  // first start, Choose your parts is never done (only the page marks it). Once means once it has an answer, finished
  // or a record that doesn't count: one that counts but couldn't be recorded (a company file not valid, the file
  // refused) is looked at again at the next start.
  carryOver() {
    if (this.store.get(CARRIED_KEY)) return;
    const counts = !this.leftForUser({ ...this.noteDone(), claude: true, companySignIn: true }).length;
    if (counts) this.recordFinished();
    if (counts && !this.finished()) return;
    Promise.resolve(this.store.update(CARRIED_KEY, true))
      .catch((err) => this.log(`Get started: could not record that its earlier steps were looked at: ${errorMessage(err)}`));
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

  // the setup has this step, whatever its part's switch says
  offered(id) {
    const c = this.company();
    const tool = toolOf(id);
    if (stepsOff(this.vscode).includes(tool ? 'tools' : id)) return false;   // the company's short list (note 822)
    if (tool) return !!c && c.mcpServers.some((s) => s.id === tool);
    if (id === 'email') return !!(c && c.email);
    if (id === 'companySignIn') return this.hasSignIn();
    return !this.signedInBy(id);
  }
  // and its part, if it has one, is on here
  shown(id) { return this.offered(id) && (!PART_OF[id] || this.on(PART_OF[id])); }

  // the steps shown and neither done nor Not Now'd in `done`
  left(done) { return this.order().filter((id) => this.shown(id) && !done[id]); }

  // a step left: Agentic Works reopens the page at each start until there is none, while the walkthrough isn't finished
  // on this machine (finished(), which its first start looks at before this)
  unfinished() { return this.left(this.noteDone()).length > 0; }

  state() {
    const c = this.company();
    const done = this.noteDone();
    const signIn = this.signIn.state();   // the GitHub, Claude, Teams and Jira controls' state (clears a Teams wait once signed in)
    const profile = this.hasSignIn() ? c.signIn.name : '';   // the company's sign-in profile's name
    const names = {
      ...NAMES,
      email: (c && c.steps.email) || 'Your email',
      companySignIn: (c && c.steps.signIn) || `Sign in to ${profile}`,
      claude: (c && c.steps.gateway) || 'Connect Claude',
    };
    const gwName = (c && c.gateway && c.gateway.name) || '';
    const gh = this.agenticWorks.github ? this.agenticWorks.github.flow.state : null;
    const companySignIn = profile ? this.companySignInState() : null;
    const takesCode = this.signIn.takesCode();
    const waiting = { github: gh ? WAIT_GITHUB[gh.phase] || '' : '', teams: this.signIn.waiting('teams') ? WAIT_BROWSER : '',
      claude: this.signIn.waiting('claude') ? (takesCode ? WAIT_CLAUDE_CODE : WAIT_CLAUDE) : this.signIn.waiting('key') && gwName ? [waitKey(gwName), asSentence(this.signIn.keyProgress)].filter(Boolean).join(' ') : '',
      // while its code is asked for, the page's own words say what to do
      companySignIn: companySignIn && companySignIn.waiting && !companySignIn.code ? waitSignIn(profile, companySignIn.where) : '' };
    // the details in the company file's words; the gateway step's are the company gateway's while one is named
    const words = { gateway: gwName, title: str(c && c.title), skillPack: (c && c.skillPack && SKILL_PACK_LABELS[c.skillPack.default]) || '',
      signIn: profile };
    const steps = this.order().filter((id) => this.shown(id)).map((id) => {
      const s = toolOf(id) ? c.mcpServers.find((x) => x.id === toolOf(id)) : null;
      if (s) return { id, tool: s.id, name: `Connect ${s.name || s.id}`, done: !!done[id], waiting: '', details: this.toolDetails(s, words) };
      return { id, name: names[id], done: !!done[id], waiting: waiting[id] || '',
        details: stepDetails(id, { companyGateway: !!gwName, words, when: takesCode ? ['code'] : [], note: c && c.notes ? c.notes[id] : '' }) };
    });
    return {
      title: `Get started with ${(c && c.title) || 'Agentic Works'}`,
      steps,
      email: c && c.email ? { domain: c.email.domain, example: c.email.example, value: this.email() } : null,
      companySignIn,
      ...signIn,
      parts: [...this.agenticWorks.parts.values()].map((e) => ({ id: e.part.id, title: e.part.title, on: this.agenticWorks.isEnabled(e.part.id) })),
    };
  }

  // A tool's details, by how it signs in (connect.kind), whether its program is downloaded first (install) and the
  // parts it signs in; the company's notes, for the tools and for those parts, head them (one not given joins as '')
  toolDetails(server, words) {
    const { notes } = this.company();
    const parts = this.partsOf(server.id);
    return stepDetails('tools', { words: { ...words, tool: server.name || server.id, button: server.connect.button },
      when: [server.connect.kind, ...(server.install ? ['install'] : []), ...parts],
      note: ['tools', ...parts].map((id) => notes[id]).join('\n\n') });
  }

  // The sign-in step's control: its Sign In out, where its page opened (the Agents part's word, while it waits), and
  // the last answer's line, with Sign In in a Private Window when the answer offered it. Signed in another way (a tab's
  // Sign In), the line goes, as the Teams step's note does. While it waits for the code its page ends with, `code` too
  // ('wanted', or 'checking' one given) and the `email` to sign in as.
  companySignInState() {
    const s = this.companySignInStep;
    const signedIn = this.ctx('perch.companySignedIn');
    const code = s.waiting ? this.ctxText('perch.companySignInCode') : '';
    return { waiting: s.waiting, where: s.waiting ? this.ctxText('perch.companySignInOpened') : '',
      text: signedIn ? '' : s.text, privateOffered: !signedIn && s.privateOffered, ...(code ? { code, email: this.email() } : {}) };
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

  // the skill pack step's list, from the Agents part, to the page it is for; `failed` ({ id, line }), a pick that failed
  // to install, is said with it
  async sendPacks(panel, failed = null) {
    let r;
    try { r = await this.vscode.commands.executeCommand('perch.skillPacks.request', { type: 'list' }); } catch (err) {
      this.post({ type: 'skillPacks', error: `The skill packs couldn't be listed: ${errorMessage(err)}` }, panel);
      return;
    }
    if (!r || !Array.isArray(r.packs)) { this.post({ type: 'skillPacks', error: "The skill packs couldn't be listed: Agents isn't running." }, panel); return; }
    const p = failed && r.packs.find((x) => x && x.id === failed.id);
    const error = failed ? `${(p && p.label) || failed.id} could not be installed: ${failed.line}` : '';
    this.post({ type: 'skillPacks', packs: r.packs, current: r.current, ...(error ? { error } : {}) }, panel);
  }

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
          if (panel === this.panel) { this.watching = true; this.pageReady = true; }
          if (this.agenticWorks.hasTools()) this.post({ type: 'rows', rows: this.agenticWorks.toolsNow().rows() }, panel);
          // a step asked for before the page was ready (open): opened now, in the state just sent, once
          if (panel === this.panel && this.stepAsked) { this.post({ type: 'openStep', step: this.stepAsked }, panel); this.stepAsked = ''; }
          break;
        case 'companySignIn': await this.companySignIn(m.privateWindow === true, panel); break;
        // while its code is asked for: a code, Copy the link or Cancel, for the Agents part, which says what is wrong with
        // the code, or that the link is copied; no answer once nothing is asked for
        case 'companySignInRequest': {
          const { ok, text } = (await run('perch.companySignIn.request', m.request)) || {};
          if (ok || text) this.post({ type: 'companySignIn', of: m.request.type, text: str(text) }, panel);
          break;
        }
        // the browser keeps the keyboard from the page: VS Code gives it as it shows the tab, not taking it from an
        // editor beside it
        case 'focusPage': if (this.panel && this.panel.active) this.reveal(); break;
        // the packs, shown in the step (note 251): the Agents part's list; a pick installs one missing, then sets it, and
        // the step is ticked by the context that sets; a failed install is said, with the list again
        case 'skillPacks': await this.sendPacks(panel); break;
        case 'skillPackPick': {
          if (typeof m.id !== 'string') break;
          this.post({ type: 'skillPacks', busy: m.id }, panel);
          let r;
          try { r = await run('perch.skillPacks.request', { type: 'pick', id: m.id }); } catch (err) { r = { ok: false, line: errorMessage(err) }; }
          await this.sendPacks(panel, r && r.ok ? null : { id: m.id, line: (r && r.line) || 'no answer' });
          break;
        }
        case 'emailSave': {
          const c = this.company();
          if (!c || !c.email) break;
          const value = companyEmail(c, m.email);
          if (!value) { this.post({ type: 'email', error: `Enter your address ending in @${c.email.domain}.` }, panel); break; }
          await this.store.update(EMAIL_KEY, value);
          // the Agents part signs the company's sign-in profile in as the address (note 821); not running, it takes the
          // saved one at its start, so a failure says nothing
          await Promise.resolve().then(() => run('perch.companyEmailSaved')).catch(() => {});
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
          if ((m.step === 'email' || m.step === 'skillPack' || toolOf(m.step)) && this.shown(m.step)) {
            this.markDone(m.step); this.refresh();
            // the walkthrough's skill pack step is done by that context, as a pick sets it (note 251): Not Now leaves Trivialpowers
            if (m.step === 'skillPack') await Promise.resolve().then(() => run('setContext', 'perch.skillPackChosen', true)).catch(() => { /* an older VS Code */ });
            break;
          }
          if (!NOT_NOW[m.step]) break;
          this.markDone(m.step);
          this.refresh();
          await run(NOT_NOW[m.step]);
          break;
        case 'codebaseOn':
          this.markDone('codebase');
          this.refresh();
          await run('agenticWorks.codebaseSearchOn');
          break;
        case 'partsDone': this.toFront(); this.partsChosen(); this.refresh(); this.openChatIfNone(); break;
        // "I'm done for now. I'll do the rest later." (Sean, 2026-12-26): no start opens the page by itself again, as
        // once finished, though the steps left stay unticked; the Connections page, for the sign-ins left, takes its
        // place
        case 'doneForNow':
          this.toFront();
          this.recordFinished({ asked: true });
          await run('agenticWorks.connections');
          if (panel) panel.dispose();
          this.openChatIfNone();
          break;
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
          const through = (async () => {
            await this.vscode.workspace.getConfiguration('agenticWorks').update(`${m.id}.enabled`, m.on, T.Global);
            await this.agenticWorks.entry(m.id).queue;   // the start or stop it set off, a refused stop's putting back too
          })();
          this.switching.add(through);
          try { await through; } finally { this.switching.delete(through); }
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

  // ---- the company's sign-in step (note 821)

  // Sign In, or Sign In in a Private Window: the Agents part signs the company's sign-in profile in, quietly (the step
  // says the answer); a press while one is out does nothing. The command failing (the Agents part not running) is
  // logged, and the line says the sign-in didn't finish; with no email saved, the page opens the email step. `inPlace`,
  // where its page ends with a code: the step asks for it.
  async companySignIn(privateWindow, panel) {
    const s = this.companySignInStep;
    if (!this.hasSignIn() || s.waiting) return;
    Object.assign(s, { waiting: true, text: '', privateOffered: false });
    this.refresh();
    let answer = null;
    try {
      answer = await this.vscode.commands.executeCommand('perch.companySignIn', { quiet: true, privateWindow, ...(this.signIn.takesCode() ? { inPlace: true } : {}) });
    } catch (err) {
      this.log(`Get started: companySignIn: ${errorMessage(err)}`);
    }
    const a = answer && typeof answer === 'object' ? answer : {};
    const said = Object.keys(SIGN_IN_LINES).find((k) => a[k] === true);
    const own = str(a.text).trim();
    let text = SIGN_IN_FAILED;
    let privateOffered = false;   // after a refusal only, as the Agents part offers it
    if (a.ok === true || a.cancelled === true) text = '';
    else if (own) { text = own; privateOffered = a.privateOffered === true; }
    else if (said) text = SIGN_IN_LINES[said](this.hasSignIn() ? this.company().signIn.name : '');
    Object.assign(s, { waiting: false, text, privateOffered });
    this.refresh();
    if (said === 'noEmail') this.post({ type: 'openStep', step: 'email' }, panel);
  }

  // ---- a company installer's first run's tab (gateway.openTabOnTalk)

  // A company installer's first run (the request file): a Claude tab opens by itself once the profile new tabs start on
  // can run, alongside other Perch tabs, empty (Sean, 2026-11-27: "if it's first time, and if the ai gateway's
  // connection is already there, it should open a chat tab"; 2026-12-18: "open by itself just empty"): the company's
  // sign-in profile once signed in, the gateway's once its key works (note 821). Neither: none, until one can.
  firstRun() {
    Object.assign(this.autoTab, { firstRun: true, settled: false, tries: 0 });
    this.refresh();
  }

  // Called with each refresh while the page is open: opens the first run's tab when every condition holds (the header above)
  maybeOpenTab() {
    const a = this.autoTab;
    if (!a.firstRun || !this.autoTabOn() || !this.panel || a.inFlight || a.timer || a.settled) return;
    // the profile new tabs start on able to run now, as the Agents part says: a step done by Not Now alone is not it
    if (!this.ctx('perch.newTabReady') || !this.running('agents')) return;
    a.inFlight = true;
    const panel = this.panel;
    this.autoOpen(panel).catch((err) => this.log(`Get started: the Claude tab could not be opened: ${errorMessage(err)}`));
  }

  async autoOpen(panel) {
    const a = this.autoTab;
    let result = 'failed';
    try {
      result = await this.vscode.commands.executeCommand(OPEN_FIRST_TAB);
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
    } else a.settled = true;   // tried enough for this window
    this.refresh();
  }

  tabOpened() {
    this.autoTab.settled = true;
    this.autoTab.firstRun = false;
    this.stopAutoTabRetry();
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
