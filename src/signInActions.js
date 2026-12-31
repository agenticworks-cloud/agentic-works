'use strict';
// The host half of the sign-in controls (src/signInControls.js): what a page's GitHub, Claude, Teams and Jira controls
// send, answered through the parts' own commands, and the state those controls show. Get started (src/getStarted.js)
// makes one; any page with the same controls can. Each page has its own: a reply goes to the page whose message it
// answers (`post`), and `onChange` is called whenever the state changed and the page should be sent it again.
//
// The Teams step's own sign-in is started in place ({ inPlace: true }): the device code (chirp.signInCode, read while
// chirp.signInCodeWaiting) shows beside the control with Copy code & open (chirp.copyCode) and Cancel
// (chirp.cancelSignIn), and is never logged. A key or token a page sends goes to the command only: nothing posted holds
// one, and only a message's type and an error's text are logged, under the page's name (`label`).
//
// With `again` (the Connections page, docs/notes/110-connections.md call 29): Teams' and Jira's controls show their own
// Sign In even when a tools row keeps the part's token file (<part>.signIn.tokenFile): the tool's Connect stays in the
// page's tools row, not in the control. That Sign In, with such a row, runs the part's own refresh first (chirp.refresh,
// jay.refresh, with { signIn: true }: the part first clears a Sign Out made in its view and heeds its file again, as its
// view's Sign In does); then, if the part is still signed out (chirp.signedIn, jay.signedIn) AGAIN_MS after the press,
// the tool's sign-in, even when the tool's check passes. Without such a row, the Sign In is Get started's. And the Teams
// code shows whenever one waits (chirp.signInCodeWaiting), whoever started the sign-in. And gh's accounts are listed there,
// added in a place of their own, and changed (note 110, "GitHub accounts"): the state also says what a sign-in waits on
// (wait), whether it is for another account (adding), what is said where one is added (addNote), and whether one of them is
// being changed (changing).
const { httpsUrl } = require('./stepDetails');
const { companyEmail, companyEmailEnv, EMAIL_KEY } = require('./company');
const { startCodeCommand, DEVICE_CODE_ENV } = require('./codeCommand');
const { signedInText, WAIT_GITHUB } = require('./githubSignIn');
const { signedInTo } = require('./ghAccounts');

// chirp.signIn resolved but chirp.signedIn isn't true: cancelled, failed, offline, or the admin-approval wall
const TEAMS_NOT_SIGNED_IN = "Teams isn't signed in. Try again, or see the Teams view for why.";
const HANDLED = ['agents', 'jiraForm', 'github', 'githubCopyCode', 'githubOpenPage', 'githubCancel', 'teamsSignIn',
  'teamsCopyCode', 'teamsCancel', 'jiraSignIn'];
const AGAIN_MS = 5000;
// `again`'s Sign In, by section: the part's refresh, its signed-in key, and its own sign-in (when no row keeps the file)
const AGAIN = {
  teams: { refresh: 'chirp.refresh', signedIn: 'chirp.signedIn', fallback: 'chirp.signIn', args: [{ inPlace: true }] },
  jira: { refresh: 'jay.refresh', signedIn: 'jay.signedIn', fallback: 'jay.signIn', args: [] },
};
const TIMERS = { set: (fn, ms) => { const t = setTimeout(fn, ms); if (t.unref) t.unref(); return t; }, clear: (t) => clearTimeout(t) };

const errorMessage = (e) => (e && e.message) || String(e);
const str = (v) => (typeof v === 'string' ? v : '');
const REMOVE = 'Remove';
// what Remove does, as its question says; `both`: VS Code is signed in to the account too
const removeDetail = (login, both) => (both
  ? `Its pull requests go from the PRs tab. Its repos stay in Repos, as VS Code is signed in to ${login} too; its Accounts menu signs it out there. Repos checked out as ${login}`
  : `Its repos and pull requests go from Repos and the PRs tab, and repos checked out as ${login}`)
  + " can't pull or push until you add it again. Nothing is deleted on GitHub.";

class SignInActions {
  // `agenticWorks`: Agentic Works (src/extension.js); `post(m)`: to the page; `onChange()`: the state changed
  // `label`: the page, in the log; `again`: Teams' and Jira's Sign In as on the Connections page (above); `reveal()`:
  // the page a tool's sign-in prompt brings forward (else Agentic Works' choice); `timers`: { set(fn, ms), clear(id) }
  constructor({ agenticWorks, vscode, post, onChange, log, deps = { startCodeCommand }, label = 'Get started', again = false, reveal, timers = TIMERS }) {
    this.agenticWorks = agenticWorks;
    this.vscode = vscode;
    this.post = post;
    this.onChange = onChange;
    this.log = log;
    this.deps = deps;
    this.label = label;
    this.again = again;
    this.reveal = reveal;
    this.timers = timers;
    // again: the wait before a tool's sign-in, by section, while one runs
    this.againWaits = { teams: null, jira: null };
    this.disposed = false;
    // gh's accounts as last read ([{ login, signedIn, active }], src/ghAccounts.js), null while not known; reads: numbers
    // each read as it begins; lastRead: the end of the one begun last
    this.accounts = null;
    this.reads = 0;
    this.lastRead = null;
    // claude: how many subscription logins are out (perch.connectClaude.request answers only once one ends)
    // key: how many Get a key requests with the company's key helper are out
    this.waits = { teams: false, claude: 0, key: 0 };
    // while a key is being fetched, Agents is asked what its helper is doing (keyStatus) every keyPollMs
    this.keyProgress = '';
    this.keyPollMs = 1000;
    this.keyPollTimer = null;
    this.notes = { teams: '', github: '', githubAdd: '' };
    this.notedUse = '';     // GitHub's notes hold while gh uses this account; '' when they don't go by that
    this.changingGithub = false;   // a change of one of gh's accounts was asked for, and isn't over
    // Teams' device code while the page's sign-in waits on it (chirp.signInCode); gen drops an answer that is stale
    this.teamsCode = null;
    this.teamsCodeGen = 0;
    // the company's program showing Microsoft's code page (teams.codeCommand), while it runs: { userCode, stop }
    this.teamsHelper = null;
  }

  // ---- what the agenticWorks object knows

  company() { const c = this.agenticWorks.company; return c && c.ok ? c.company : null; }
  title(id, dflt) { return this.agenticWorks.parts.has(id) ? this.agenticWorks.entry(id).part.title : dflt; }
  // a part has started (its commands are registered): a key or token is sent to its command only then, so it never
  // leaves the extension host for a command that isn't there yet
  running(id) { return this.agenticWorks.parts.has(id) && this.agenticWorks.state(id) === 'on'; }
  ctx(k) { return !!(this.agenticWorks.contexts && this.agenticWorks.contexts.get(k) === true); }
  store() { return this.agenticWorks.base && this.agenticWorks.base.globalState; }
  email() { const s = this.store(); return companyEmail(this.company(), s && s.get(EMAIL_KEY)); }

  rowFor(section) {
    if (!this.agenticWorks.hasTools()) return '';
    const file = this.vscode.workspace.getConfiguration(section).get('signIn.tokenFile', '');
    return (typeof file === 'string' && file && this.agenticWorks.toolsNow().rowForTokenFile(file)) || '';
  }

  /** Whether a sign-in of this control is out: github, teams, claude (a subscription login) or key (Get a key). */
  waiting(id) {
    if (id === 'github') return !!(this.agenticWorks.github && this.agenticWorks.github.flow.state);
    if (id === 'teams') return !!this.waits.teams;
    return this.waits[id] > 0;
  }

  // Whether a Claude sign-in's page ends with a code here, as the Agents part has it (its takesCode, note 230): with VS
  // Code in a browser, on Linux or a Mac; never in the VS Code app
  takesCode() { return this.vscode.env.uiKind === this.vscode.UIKind.Web && (process.platform === 'linux' || process.platform === 'darwin'); }

  // ---- state

  /** The four controls' state, as the page shows it. */
  state() {
    const c = this.company();
    const teamsSigned = this.ctx('chirp.signedIn');
    if (teamsSigned) this.waits.teams = false;
    const gwName = (c && c.gateway && c.gateway.name) || '';
    // the code shows while the page's own sign-in waits on it (with `again`, any sign-in), and goes once signed in or cancelled
    const teamsCode = !teamsSigned && (this.waits.teams || this.again) && this.ctx('chirp.signInCodeWaiting') ? this.teamsCode : null;
    const signingIn = this.agenticWorks.github, gh = signingIn ? signingIn.flow.state : null;
    const logins = signedInTo(this.accounts), uses = this.ghUses();
    const jira = this.vscode.workspace.getConfiguration('jira');
    const jiraFile = jira.get('signIn.tokenFile', '');
    // the site the user set (user scope only, as the Jira part reads it: never a workspace's), else the company file's;
    // the email is the one the email step saved, else the company file's. The page fills both in unless the user has
    // typed another.
    const userSite = (jira.inspect('site') || {}).globalValue;
    const jiraSite = str(userSite) || str(c && c.jira && c.jira.site);
    const saved = this.email();
    // the tools row keeping Teams' or Jira's token file, which Get started's control shows in place of its Sign In;
    // with `again`, none: the control's own Sign In shows (signInAgain), and the tool's Connect stays in the tools row
    const rowId = (section) => (this.again ? '' : this.rowFor(section));
    return {
      claude: { companyGateway: gwName, keyCommand: !!(c && c.gateway && c.gateway.keyCommand), keyRunning: this.waits.key > 0, refused: this.refusal(), ...(this.takesCode() && { takesCode: true }) },
      github: { logins, running: !!gh, phase: gh ? gh.phase : '', code: gh && gh.code ? { ...gh.code } : null, note: this.notes.github,
        // of several, the one gh uses; the Connections page marks it on its line
        ...(!this.again && logins.length > 1 && uses && { uses }),
        ...(this.again && { wait: gh ? WAIT_GITHUB[gh.phase] : '', adding: !!(signingIn && signingIn.add), addNote: this.notes.githubAdd, changing: !!this.agenticWorks.ghChange }) },
      teams: { rowId: rowId('teams'), note: teamsSigned ? '' : this.notes.teams, code: teamsCode ? { ...teamsCode } : null },
      jira: { rowId: rowId('jira'), site: jiraSite, email: saved || str(c && c.jira && c.jira.email), form: !(typeof jiraFile === 'string' && jiraFile) },
    };
  }

  // The Agents part's word that the gateway refuses the saved key (perch.gatewayRefused: its reason, or true without one)
  refusal() {
    const c = this.company();
    const raw = this.agenticWorks.contexts && this.agenticWorks.contexts.get('perch.gatewayRefused');
    if (!(c && c.gateway) || !raw) return null;
    return { reason: typeof raw === 'string' ? raw : '' };
  }

  /** A context key changed: the Teams code is read when its sign-in starts waiting on one. */
  contextChanged(key) {
    if (key === 'chirp.signInCodeWaiting') this.readTeamsCode();
  }

  /** gh's accounts, read again. Of two reads at once the one begun last counts: the other's list may be from before a
   *  change. Resolves once that one has ended. */
  readLogins() {
    const n = ++this.reads;
    this.lastRead = Promise.resolve().then(() => this.agenticWorks.ghAccounts()).catch(() => null).then((accounts) => {
      if (n !== this.reads) return this.lastRead;
      this.accounts = accounts;
      if (this.notedUse && ![this.notedUse, ''].includes(this.ghUses())) this.forgetGithubNotes();
      this.onChange();
      return undefined;
    });
    return this.lastRead;
  }
  /** The account gh uses, by its list as last read; '' when that doesn't say. */
  ghUses() { return ((this.accounts || []).find((a) => a.active) || { login: '' }).login; }

  // ---- from the page

  /** Answers a message of the sign-in controls and resolves true; any other message is not taken (false). `post` is
   *  this page's own, unless the caller names one to reply through. */
  async handle(m, post = this.post) {
    if (!m || !HANDLED.includes(m.type)) return false;
    const run = (id, ...a) => this.vscode.commands.executeCommand(id, ...a);
    try {
      switch (m.type) {
        case 'agents': await this.agents(m, post, run); break;
        case 'jiraForm': {
          const notRunning = { type: 'jira', error: `${this.title('jira', 'Jira')} isn't running.` };
          if (!this.running('jira')) { post(notRunning); break; }
          let reply;
          try {
            const error = await run('jay.signInWith', { site: str(m.site), email: str(m.email), token: str(m.token) });
            reply = { type: 'jira', error: typeof error === 'string' && error ? error : null };
          } catch (err) {
            this.log(`${this.label}: jiraForm: ${errorMessage(err)}`);
            reply = notRunning;
          }
          post(reply);
          break;
        }
        case 'github': this.githubSignIn({ add: m.add === true }); break;
        case 'githubCopyCode': await this.agenticWorks.copyGithubCode(); break;
        case 'githubOpenPage': await this.agenticWorks.openGithubPage(); break;
        case 'githubCancel': this.agenticWorks.cancelGithubSignIn(); break;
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
        case 'teamsSignIn': await this.teamsSignIn(); break;
        case 'jiraSignIn':
          if (this.again && this.rowFor('jira')) await this.signInAgain('jira');
          else await this.agenticWorks.toolSignIn('jira', 'jay.signIn', { panel: false });
          break;
        default: break;
      }
    } catch (err) {
      this.log(`${this.label}: ${m.type}: ${errorMessage(err)}`);
    }
    return true;
  }

  // `again`'s Sign In (call 29): the part's own refresh first, asked to clear a Sign Out made in its view ({ signIn:
  // true }); then, if it is still signed out AGAIN_MS later, the tool's sign-in, even when its check passes (force).
  // Pressed again while it waits, the same wait.
  async signInAgain(section) {
    const a = AGAIN[section];
    if (this.againWaits[section]) return;
    this.againWaits[section] = this.timers.set(() => {
      this.againWaits[section] = null;
      if (this.disposed || this.ctx(a.signedIn)) return;
      Promise.resolve()
        .then(() => this.agenticWorks.toolSignIn(section, a.fallback, { panel: false, args: a.args, force: true, reveal: this.reveal }))
        .catch((err) => this.log(`${this.label}: ${section}: ${errorMessage(err)}`));
    }, AGAIN_MS);
    if (this.running(section)) await this.vscode.commands.executeCommand(a.refresh, { signIn: true });
  }

  async agents(m, post, run) {
    const notRunning = { type: 'agents', error: `${this.title('agents', 'Agents')} isn't running.` };
    if (!this.running('agents')) { post(notRunning); return; }
    // Claude's login answers only once it ends: the step says it is waiting until then
    const of = m.request && typeof m.request.type === 'string' ? m.request.type : '';
    const login = of === 'subscription';
    // Get a key with the company's key helper: the step says so until it ends (the key stays in the Agents part)
    const c = this.company();
    const keyRun = of === 'getKey' && !!(c && c.gateway && c.gateway.keyCommand);
    const waits = login ? 'claude' : keyRun ? 'key' : '';
    if (waits) { this.waits[waits]++; this.onChange(); }
    if (waits === 'key') this.schedulePoll();
    let reply;
    try {
      const replies = await run('perch.connectClaude.request', m.request);
      reply = { type: 'agents', replies: Array.isArray(replies) ? replies : [], of };
    } catch (err) {
      this.log(`${this.label}: agents: ${errorMessage(err)}`);
      reply = notRunning;
    } finally {
      if (waits) this.waits[waits]--;
      if (waits === 'key' && this.waits.key <= 0) { clearTimeout(this.keyPollTimer); this.keyPollTimer = null; this.keyProgress = ''; }
    }
    post(reply);
    if (waits) this.onChange();
  }

  /** While a key is being fetched: ask Agents what its helper is doing, and again in keyPollMs. */
  schedulePoll() {
    if (this.disposed || this.keyPollTimer || this.waits.key <= 0) return;
    this.keyPollTimer = setTimeout(() => { this.keyPollTimer = null; this.pollKey(); }, this.keyPollMs);
    if (this.keyPollTimer.unref) this.keyPollTimer.unref();
  }
  async pollKey() {
    if (this.waits.key <= 0) return;
    try {
      const replies = await this.vscode.commands.executeCommand('perch.connectClaude.request', { type: 'keyStatus' });
      const st = Array.isArray(replies) ? replies.find((r) => r && r.type === 'gatewayKeyStatus') : null;
      const progress = st && st.running ? str(st.progress) : '';
      if (this.waits.key > 0 && progress !== this.keyProgress) { this.keyProgress = progress; this.onChange(); }
    } catch (_) { /* Agents went away: its answer to getKey ends the wait */ }
    this.schedulePoll();
  }

  // ---- GitHub

  // GitHub's sign-in on the page (Agentic Works' startGithubSignIn): the step shows its phase and code while it runs.
  // `add`: for another account than those gh has; `want`: for one of these
  githubSignIn({ add, want }) {
    this.forgetGithubNotes();
    this.agenticWorks.startGithubSignIn({ add, want });
    this.onChange();
  }

  /** How it went, from Agentic Works, whoever started it: what there is to say of it (signedInText), or why it didn't go
   *  through, unless cancelled; the logins read again. With `again`, one that went through is spoken of where an account is
   *  added too, in sight: the row closes once GitHub is connected. */
  githubDone(r) {
    this.forgetGithubNotes();
    this.notes[this.again && (r.add || r.ok) ? 'githubAdd' : 'github'] = r.ok ? signedInText(r, { change: !this.again }) : r.error || '';
    if (r.ok) this.notedUse = (r.kept && r.before) || r.login;
    this.onChange();
    this.readLogins();
  }

  forgetGithubNotes() { this.notes.github = this.notes.githubAdd = this.notedUse = ''; }

  /** One of the accounts added to gh made its default (`what`: 'default'), or out of gh on this computer ('remove'), which is
   *  asked first. Why it couldn't be is said where one is added: in sight, whatever became of the account's line. Pressed
   *  again meanwhile, by a page that hasn't its buttons off yet, it does nothing. */
  async changeGithub(what, login) {
    if (this.changingGithub) return;
    this.changingGithub = true;
    try {
      if (what === 'remove') {
        const detail = removeDetail(login, await this.vscodeHas(login));
        const picked = await this.vscode.window.showWarningMessage(`Remove ${login} from gh on this computer?`, { modal: true, detail }, REMOVE);
        if (picked !== REMOVE) return;
      }
      this.forgetGithubNotes();
      const why = (await this.agenticWorks.changeGithubAccount(what, login)).replace(/\.$/, '');
      if (why) {
        this.notes.githubAdd = what === 'remove' ? `${login} couldn't be removed: ${why}.` : `gh couldn't be set to ${login}: ${why}.`;
        this.notedUse = this.ghUses();
      }
      this.onChange();
    } finally { this.changingGithub = false; }
  }

  // Whether VS Code has a GitHub account of its own by that login, which Repos lists too; no when it doesn't say
  async vscodeHas(login) {
    try { return (await this.vscode.authentication.getAccounts('github')).some((a) => a.label === login); } catch { return false; }
  }

  // ---- Teams

  // With a tools row for teams.signIn.tokenFile, that row signs in in the page (with `again`, Teams' refresh first);
  // else Teams' own sign-in in the browser, and the step waits until chirp.signedIn. chirp.signIn resolves quietly when
  // the sign-in doesn't finish (cancelled, failed, offline, admin approval needed): then the waiting line goes and a
  // short note says so.
  async teamsSignIn() {
    const viaRow = !!this.rowFor('teams');
    if (viaRow && this.again) { await this.signInAgain('teams'); return; }
    if (!viaRow) {
      this.waits.teams = true;
      this.notes.teams = '';
      this.onChange();
    }
    try {
      await this.agenticWorks.toolSignIn('teams', 'chirp.signIn', { panel: false, args: [{ inPlace: true }] });
    } catch (err) {
      this.waits.teams = false;
      this.onChange();
      throw err;
    }
    if (viaRow) return;
    if (!this.ctx('chirp.signedIn')) {
      this.waits.teams = false;
      this.notes.teams = TEAMS_NOT_SIGNED_IN;
    }
    this.onChange();
  }

  readTeamsCode() {
    const gen = ++this.teamsCodeGen;
    if (!this.ctx('chirp.signInCodeWaiting') || !this.running('teams')) { this.teamsCode = null; this.stopTeamsHelper(); return; }
    Promise.resolve().then(() => this.vscode.commands.executeCommand('chirp.signInCode')).then((c) => {
      if (gen !== this.teamsCodeGen) return;
      const ok = c && typeof c.userCode === 'string' && c.userCode && typeof c.verificationUri === 'string';
      this.teamsCode = ok ? { userCode: c.userCode, verificationUri: c.verificationUri } : null;
      if (this.teamsHelper && (!this.teamsCode || this.teamsCode.userCode !== this.teamsHelper.userCode)) this.stopTeamsHelper();
      this.onChange();
    }, (err) => { if (gen === this.teamsCodeGen) { this.teamsCode = null; this.log(`${this.label}: the Teams code could not be read: ${errorMessage(err)}`); } });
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
    const s = this.store();
    const env = { ...process.env, ...companyEmailEnv(c, s && s.get(EMAIL_KEY)), [DEVICE_CODE_ENV]: userCode };
    const run = this.deps.startCodeCommand([...c.teams.codeCommand, verificationUri], { env });
    const h = { userCode, stop: run.stop };
    this.teamsHelper = h;
    this.log(`${this.label}: Teams: the company's program opens Microsoft's sign-in code page`);
    // not awaited: the program runs while the person signs in
    run.done.then((r) => this.teamsHelperEnded(h, r, verificationUri)).catch(() => { /* logged or nothing to do */ });
  }

  async teamsHelperEnded(h, r, verificationUri) {
    if (this.teamsHelper === h) this.teamsHelper = null;
    if (r.stopped || r.code === 0 || r.code === 2) return;
    this.log(`${this.label}: Teams: the company's program for the code page ${r.error ? `could not be started (${r.error})` : `ended with ${r.signal || `code ${r.code}`}`}; Microsoft's page opens in the browser`);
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
    clearTimeout(this.keyPollTimer); this.keyPollTimer = null;
    for (const k of Object.keys(this.againWaits)) { if (this.againWaits[k]) this.timers.clear(this.againWaits[k]); this.againWaits[k] = null; }
  }
}

module.exports = { SignInActions, HANDLED };
