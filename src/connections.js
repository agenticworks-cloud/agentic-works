'use strict';
// The host of Agentic Works: Connections (docs/notes/110-connections.md; the page is src/connectionsPage.js): one editor
// tab at a time, kept alive while hidden and not brought back after a reload. Its rows are Get started's, for the parts
// that are on, made from the parts' answers by src/connectionRows.js.
//
// It asks each part that is on through the part's request command, <prefix>.connectionState: plainly, waiting 2 s,
// when the page is made and each time it comes to the front; with { fresh: true }, waiting 10 s, on Check all, which
// checks the tools rows too; and plainly again each time the part's change signal (the number in <prefix>.connection)
// goes up. A part has at most one ask out and one more waiting behind it, however often it signals, and none is asked
// while the page is closed. A part that is on but not running (starting, or failed to), or whose command is missing,
// throws or answers anything but { rows }, isn't running; one past the limit didn't answer in time, and what it
// answers late is dropped (its signal brings the news through the next ask). An answer is cut to Row's fields before
// it is kept (cleanAnswer): nothing else a part sends reaches the page. The tools rows never checked are checked when
// the page is made.
//
// The page's messages are taken only for what it was sent (a GitHub account of the row it drew, a sign-in control's
// message while its row is drawn, a profile row's button while that row is drawn and Agents runs) and a link only when
// it is https (call 35); a message of a sign-in flow that runs (a code, Copy code & open, Cancel) is taken whenever the
// flow runs, so the user can always stop it. The sign-in controls' go to src/signInActions.js, made with `again` (call
// 29), a tools row's to Connect Your Tools' host, a profile row's to Agents (perch.profileAction, note 230), and a
// group box's (perch.groupAction, note 232), for a group of the last state sent.
const { randomBytes } = require('node:crypto');
const { connectionsHtml } = require('./connectionsPage');
const { cleanAnswer, pageRows, pageGroups, addAt, clock, PROFILE } = require('./connectionRows');
const { SignInActions, HANDLED } = require('./signInActions');
const { STEPS_OFF_ALLOWED } = require('./company');

const VIEW_TYPE = 'agenticWorks.connections';
const PLAIN_MS = 2000;
const FRESH_MS = 10000;   // Check all's limit, for each part and for the tools
// the parts asked, by id: the prefix of their request command and of their change signal
const PREFIX = { agents: 'perch', jira: 'jay', teams: 'chirp', pullRequests: 'kestrel', repos: 'gannet' };
const PART_IDS = Object.keys(PREFIX);
const SIGNAL_OF = new Map(PART_IDS.map((id) => [`${PREFIX[id]}.connection`, id]));
// the sign-in controls' messages (src/signInActions.js's HANDLED), by the row whose control sends them (call 35); Connect
// Claude's (agents) come from the row marked as having its control (claudeRow)
const CONTROL_ROW = {
  jiraForm: 'jira', jiraSignIn: 'jira', github: 'github', githubCopyCode: 'github', githubOpenPage: 'github',
  githubCancel: 'github', teamsSignIn: 'teams', teamsCopyCode: 'teams', teamsCancel: 'teams',
};
// what a profile row's buttons ask of Agents' perch.profileAction (R56), with the profile's id; Add a profile… asks 'add'
const PROFILE_ACTIONS = ['signIn', 'deviceCode', 'change', 'rename', 'remove'];
// what an account's line asks for beside its Sign In, for one added to gh (note 110, "GitHub accounts")
const GITHUB_CHANGES = ['default', 'remove'];
// what a group box's buttons and choice ask of Agents' perch.groupAction (note 232), with the group's key
const GROUP_ACTIONS = ['rename', 'remove', 'due'];
/** The parts' change signals: context keys Agentic Works watches (src/extension.js) for this page alone. */
const CONNECTION_KEYS = [...SIGNAL_OF.keys()];
// a configuration change of these draws the page again: the parts' switches, Jira's site and token file, Teams' token file
const WATCHED_SETTINGS = ['agenticWorks', 'jira', 'teams.signIn.tokenFile'];

// the steps agenticWorks.getStarted.stepsOff leaves out (the company's short list, note 822): the names it allows, as an
// array, and nothing else; Get started and this page both read it
function stepsOff(vscode) {
  const v = vscode.workspace.getConfiguration('agenticWorks').get('getStarted.stepsOff');
  return Array.isArray(v) ? v.filter((id) => STEPS_OFF_ALLOWED.includes(id)) : [];
}
const TIMERS = { set: (fn, ms) => { const t = setTimeout(fn, ms); if (t.unref) t.unref(); return t; }, clear: (t) => clearTimeout(t) };

const errorMessage = (e) => (e && e.message) || String(e);
const isObject = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);

class Connections {
  // `agenticWorks`: Agentic Works (src/extension.js); `now()`: the clock; `timers`: { set(fn, ms), clear(id) } (both
  // fakes in tests)
  constructor({ agenticWorks, vscode, log, now = Date.now, timers = TIMERS }) {
    this.agenticWorks = agenticWorks;
    this.vscode = vscode;
    this.log = log;
    this.now = now;
    this.timers = timers;
    this.disposed = false;
    this.panel = null;
    this.active = false;        // the panel was in front when VS Code last said
    this.answers = {};          // part id → { rows, groups } (cleaned), or { error: 'notRunning' | 'timeout' }
    this.slots = new Map();     // part id → { out, next }: the ask out to it, and the one waiting behind it
    this.asked = 0;             // numbers each ask as it begins
    this.since = new Map();     // part id → the earliest ask whose answer is still kept
    this.holding = 0;           // while not 0, no state is sent: what a group's command changed is being asked
    this.limits = new Set();    // the timers of what is out (the asks, the tools' check), cleared when Agentic Works stops
    this.checkedAt = null;      // when every part was last asked: opening, coming to the front, Check all
    this.checking = false;      // a Check all is out
    this.pick = null;           // the row the page was opened at
    this.pickSeq = 0;           // goes up with each open at a row: the page then selects `pick`, and opens it
    this.drawn = [];            // the rows of the last state sent: what the page's messages may name
    this.drawnGroups = [];      // and its groups
    // the GitHub, Claude, Teams and Jira controls' host half (src/signInActions.js)
    this.signIn = new SignInActions({ agenticWorks, vscode, post: (m) => this.post(m), onChange: () => this.send(), log,
      label: 'Connections', again: true, reveal: () => this.open(), timers });
    this.subs = [vscode.workspace.onDidChangeConfiguration((e) => {
      if (WATCHED_SETTINGS.some((k) => e.affectsConfiguration(k))) this.changed();
    })];
  }

  /** Opens the page, or brings it forward. `opts.row`, a row it draws (canPick), is picked: the page selects it and
   *  opens it. With `opts.add`, at GitHub's row, the sign-in of another account is begun too: Repos' Add Account… */
  open(opts) {
    if (this.disposed) return null;
    const row = isObject(opts) && this.canPick(opts.row) ? opts.row : null;
    const add = row === 'github' && opts.add === true;
    if (row) { this.pick = row; this.pickSeq += 1; }
    if (this.panel) {
      this.panel.reveal();
      if (row) this.send();
      if (add) this.signIn.githubSignIn({ add });
      return this.panel;
    }
    if (!row) this.pick = null;   // a page made with no row picks none
    const vscode = this.vscode;
    const panel = vscode.window.createWebviewPanel(VIEW_TYPE, 'Connections', vscode.ViewColumn.Active,
      { enableScripts: true, retainContextWhenHidden: true, localResourceRoots: [] });
    this.panel = panel;
    this.active = true;
    this.drawn = [];
    this.drawnGroups = [];
    const subs = [
      panel.webview.onDidReceiveMessage((m) => this.onMessage(m)),
      panel.onDidChangeViewState(() => this.viewChanged(panel)),
    ];
    panel.onDidDispose(() => {
      for (const d of subs) d.dispose();
      if (this.panel !== panel) return;
      this.panel = null; this.active = false; this.drawn = []; this.drawnGroups = [];
      this.signIn.forgetGithubNotes();   // they are of what was just done, not for a page opened later
    });
    panel.webview.html = connectionsHtml({ nonce: randomBytes(16).toString('hex'), cspSource: panel.webview.cspSource });
    this.askAll();
    this.checkNeverChecked();
    if (add) this.signIn.githubSignIn({ add });
    return panel;
  }

  // VS Code moved the panel: back in front after another tab, every part is asked again
  viewChanged(panel) {
    if (panel !== this.panel) return;
    const was = this.active;
    this.active = !!panel.active;
    if (this.active && !was) this.askAll();
  }

  /** A context key Agentic Works watches was set: a part's change signal asks that part again; any other (a sign-in, a
   *  Teams code waiting) draws the page again. */
  partChanged(key) {
    if (this.disposed) return;
    this.signIn.contextChanged(key);
    const id = SIGNAL_OF.get(key);
    if (id) this.ask(id);
    else this.send();
  }

  /** The parts or the tools changed (a part started, stopped or failed; a tools row; a setting; GitHub's sign-in): the
   *  answer of a part no longer running goes, a running part with none is asked, and the page is drawn again. */
  changed() {
    if (this.disposed) return;
    for (const id of PART_IDS) {
      if (!this.running(id)) delete this.answers[id];
      else if (!this.answers[id] && !this.asking(id)) this.ask(id);
    }
    this.send();
  }

  /** How GitHub's sign-in went, from Agentic Works, whoever started it (see src/signInActions.js) */
  githubDone(r) { if (!this.disposed) this.signIn.githubDone(r); }

  // ---- the asks

  // every part that is on, plainly (one on but not running reads so, unasked), and gh, whose accounts another window or a
  // terminal may have changed
  askAll() {
    this.checkedAt = this.now();
    for (const id of PART_IDS) this.ask(id);
    this.signIn.readLogins();
    this.send();
  }

  asking(id) { const slot = this.slots.get(id); return !!(slot && slot.out); }

  // One ask out to a part at a time, and one more waiting behind it: signals while one is out make one more ask, not
  // one each, and a fresh ask joining the one waiting makes it fresh. Resolves once the ask (or the one it joined) has
  // ended. None while the page is closed, nor to a part not running.
  ask(id, { fresh = false } = {}) {
    if (!this.panel || this.disposed || !this.running(id)) return Promise.resolve();
    let slot = this.slots.get(id);
    if (!slot) { slot = { out: null, next: null }; this.slots.set(id, slot); }
    if (slot.out) {
      if (!slot.next) {
        let done;
        const ended = new Promise((resolve) => { done = resolve; });
        slot.next = { fresh, ended, done };
      } else if (fresh) slot.next.fresh = true;
      return slot.next.ended;
    }
    slot.out = this.askOnce(id, fresh).then(() => {
      slot.out = null;
      const next = slot.next;
      slot.next = null;
      if (next) this.ask(id, { fresh: next.fresh }).then(next.done);
    });
    return slot.out;
  }

  // The part's request command, within its limit: the answer is kept cleaned; past the limit the ask ends with a
  // timeout, and an answer after that is dropped. A command that throws, or an answer that can't be cleaned, is a part
  // not running. An answer too old to keep (keep) is dropped, and a fresh one asked for again, plainly. Never rejects.
  askOnce(id, fresh) {
    const command = `${PREFIX[id]}.connectionState`, seq = ++this.asked;
    return new Promise((resolve) => {
      let timer = null;
      let ended = false;
      const end = (answer) => {
        if (ended) return;
        ended = true;
        this.timers.clear(timer);
        this.limits.delete(timer);
        if (!this.keep(id, seq, answer) && fresh) this.ask(id);
        resolve();
        this.send();
      };
      timer = this.timers.set(() => end({ error: 'timeout' }), fresh ? FRESH_MS : PLAIN_MS);
      this.limits.add(timer);
      Promise.resolve()
        .then(() => (fresh ? this.vscode.commands.executeCommand(command, { fresh: true }) : this.vscode.commands.executeCommand(command)))
        .then((raw) => this.cleaned(raw))
        .then(end, (err) => {
          if (!ended) this.log(`Connections: ${command}: ${errorMessage(err)}`);
          end({ error: 'notRunning' });
        });
    });
  }

  // The answer of ask number `seq` kept, unless one of a later ask is, or a group's command has ended since it began
  keep(id, seq, answer) {
    if (this.disposed || !this.running(id) || seq < (this.since.get(id) || 0)) return false;
    this.since.set(id, seq);
    this.answers[id] = answer;
    this.readUnlisted(answer);
    return true;
  }

  // An account a part has from gh and gh's list as the page last read it lacks was added elsewhere, as in a terminal: the
  // list is read again. Not while an account is changed: the part may name one just gone, and the list is read at its end
  readUnlisted(answer) {
    const held = this.signIn.accounts;
    if (!held || this.agenticWorks.ghChange) return;
    const told = (answer.rows || []).flatMap((r) => r.accounts || []).filter((a) => a.via === 'gh');
    if (told.some((a) => !held.some((h) => h.login === a.login))) this.signIn.readLogins();
  }

  // A part's answer read anew once a group's command is over, ahead of the queue: an ask that is out may take 10 s, and
  // until an answer is kept the page would show what was there before. No ask begun before now is kept, and nothing is
  // sent until this one has answered, failed or passed its limit. The last two leave the answer as it was, and the part
  // is asked again, plainly: what the command changed would show only with the next ask else
  async readAfter(id) {
    this.since.set(id, ++this.asked);
    const seq = ++this.asked, command = `${PREFIX[id]}.connectionState`;
    this.holding += 1;
    let kept = false;
    try {
      const answer = await this.within(Promise.resolve().then(() => this.vscode.commands.executeCommand(command)).then((raw) => this.cleaned(raw)), PLAIN_MS);
      if (answer && answer.rows) kept = this.keep(id, seq, answer);
    } catch (err) {
      this.log(`Connections: ${command}: ${errorMessage(err)}`);
    } finally {
      this.holding -= 1;
      this.send();
      if (!kept) this.ask(id);
    }
  }

  // An answer as it is kept: its rows and groups cut to their fields and sizes; anything but { rows: [...] } is a part
  // not running
  cleaned(raw) {
    return isObject(raw) && Array.isArray(raw.rows) ? cleanAnswer(raw, this.now()) : { error: 'notRunning' };
  }

  // Check all: every part asked fresh and the tools checked, each within Check all's limit. The page says it is
  // checking until all have ended, and then is sent a state that says it no longer is, whatever happened.
  async checkAll() {
    if (this.checking || !this.panel) return;
    this.checking = true;
    this.checkedAt = this.now();
    this.signIn.readLogins();
    this.send();
    try {
      const asks = PART_IDS.map((id) => this.ask(id, { fresh: true }));
      const tools = this.agenticWorks.hasTools()
        ? this.within(Promise.resolve().then(() => this.agenticWorks.toolsNow().checkAll()), FRESH_MS)
          .catch((err) => this.log(`Connections: the tools check failed: ${errorMessage(err)}`))
        : null;
      await Promise.all([...asks, tools]);
    } catch (err) {
      this.log(`Connections: Check all: ${errorMessage(err)}`);
    } finally {
      this.checking = false;
      this.send();
    }
  }

  // `p`, or nothing once `ms` have passed
  within(p, ms) {
    let timer = null;
    const limit = new Promise((resolve) => { timer = this.timers.set(resolve, ms); });
    this.limits.add(timer);
    return Promise.race([p, limit]).finally(() => { this.timers.clear(timer); this.limits.delete(timer); });
  }

  // The tools rows never checked are checked when the page is made, as Get started checks them; not when it comes to
  // the front
  checkNeverChecked() {
    if (!this.agenticWorks.hasTools()) return;
    const tools = this.agenticWorks.toolsNow();
    for (const r of tools.rows()) {
      if (typeof r.checkedAt === 'number') continue;
      Promise.resolve().then(() => tools.check(r.id))
        .catch((err) => this.log(`Connections: ${r.name || r.id}: the check failed: ${errorMessage(err)}`));
    }
  }

  // ---- state

  company() { const c = this.agenticWorks.company; return c && c.ok ? c.company : null; }

  // A part is on while its switch is on; one on that hasn't started yet, or failed to, isn't running, and its row says so
  on(id) { return this.agenticWorks.parts.has(id) && this.agenticWorks.isEnabled(id); }
  running(id) { return this.agenticWorks.parts.has(id) && this.agenticWorks.state(id) === 'on'; }

  // the rows drawn, as Get started's steps: GitHub while Pull Requests or Repos is on, the tools with a company file
  // that lists some, Claude's place and Codex's while Agents is on. While Agents runs and answers its profiles' rows,
  // they take Claude's place and Codex's goes (pageRows); until then, today's claude and codex rows show (R64)
  shown() {
    const on = (id) => this.on(id);
    const off = stepsOff(this.vscode);   // a step left out of Get started has no row here either
    return { github: on('pullRequests') || on('repos'), claude: on('agents') && !off.includes('claude'), tools: this.agenticWorks.hasTools() && !off.includes('tools'), teams: on('teams'), jira: on('jira'), codex: on('agents'), companyFile: this.companySource() !== '' };
  }
  // agenticWorks.companySource, the company's file's location; '' when none is set
  companySource() {
    const v = this.vscode.workspace.getConfiguration('agenticWorks').get('companySource', '');
    return typeof v === 'string' ? v.trim() : '';
  }
  rowIds() { return Object.entries(this.shown()).filter(([, shown]) => shown).map(([id]) => id); }

  // A row `open` may pick: one of the rows shown; or a profile's (R62), drawn, or one that Agents' answer still to come
  // may bring, as the page is being made or while an ask is out to it (the page picks it once it is drawn)
  canPick(row) {
    if (typeof row !== 'string') return false;
    if (!row.startsWith(PROFILE)) return this.rowIds().includes(row);
    if (row.length === PROFILE.length || !this.running('agents')) return false;
    return this.drawn.some((r) => r.id === row) || !this.panel || this.asking('agents');
  }

  // the tools rows, each with its doneWhen from the company file: pageRows finds the row of a part's token file by it
  toolRows() {
    if (!this.agenticWorks.hasTools()) return [];
    const doneWhen = new Map(this.company().mcpServers.map((s) => [s.id, s.connect.doneWhen]));
    return this.agenticWorks.toolsNow().rows().map((r) => {
      const d = doneWhen.get(r.id);
      return { ...r, doneWhen: d ? { file: d.file } : null };
    });
  }

  rows() {
    const titles = {};
    const answers = {};
    for (const id of PART_IDS) {
      if (!this.agenticWorks.parts.has(id)) continue;
      titles[id] = this.agenticWorks.entry(id).part.title;
      // a part that is off has no answer at all: the GitHub row tells from that which of its two parts is on; one running
      // that hasn't answered yet has no rows, and says so (Claude's place then shows today's claude row, not checked yet)
      if (this.on(id)) answers[id] = this.running(id) ? this.answers[id] || { rows: [], pending: true } : { error: 'notRunning' };
    }
    const tools = this.toolRows();
    // a part's token file, as the row that keeps it has it (the row signInActions finds for the setting)
    const fileOf = (section) => {
      const id = this.signIn.rowFor(section);
      const t = id ? tools.find((r) => r.id === id) : null;
      return t && t.doneWhen ? t.doneWhen.file : '';
    };
    // the files whose sign-in is in VS Code's storage (note 140), as its keeper has it now
    const { signIns } = this.agenticWorks;
    const keptFiles = signIns ? tools.filter((t) => t.doneWhen && signIns.service.keptHere(t.doneWhen.file)).map((t) => t.doneWhen.file) : [];
    return pageRows({ company: this.company(), shown: this.shown(), titles, answers, tools, tokenFiles: { teams: fileOf('teams'), jira: fileOf('jira') }, keptFiles, companyFile: { source: this.companySource(), sync: this.agenticWorks.companySync }, takesCode: this.signIn.takesCode(), ghAccounts: this.signIn.accounts, now: this.now() });
  }

  state() {
    const c = this.company();
    const rows = this.rows();
    return {
      title: (c && c.title) || 'Agentic Works',
      checkedAt: this.checkedAt,
      checkedText: this.checkedAt === null ? '' : `Checked ${clock(this.checkedAt, this.now())}`,
      checking: this.checking,
      rows,
      groups: pageGroups(rows, this.answers.agents),   // the boxes around the rows (note 232)
      addAt: addAt(rows, { company: c, shown: this.shown() }),   // where ＋ Add a profile… goes among the rows, or null
      pick: this.pick,
      pickSeq: this.pickSeq,
      controls: this.signIn.state(),
      tools: this.agenticWorks.hasTools() ? this.agenticWorks.toolsNow().rows() : [],
    };
  }

  // To the page, unless it is gone or another has replaced it
  post(m, panel = this.panel) {
    if (!panel || panel !== this.panel) return;
    Promise.resolve(panel.webview.postMessage(m)).catch(() => { /* the page just closed */ });
  }

  // The state to the page; what it drew is noted, for the messages it sends back
  send(panel = this.panel) {
    if (this.disposed || this.holding || !panel || panel !== this.panel) return;
    try {
      const state = this.state();
      this.drawn = state.rows;
      this.drawnGroups = state.groups;
      this.post({ type: 'state', state }, panel);
    } catch (err) {
      this.log(`Connections: the state could not be sent: ${errorMessage(err)}`);
    }
  }

  // ---- from the page

  async onMessage(m) {
    if (!isObject(m) || typeof m.type !== 'string') return;
    const panel = this.panel;
    if (!this.takes(m)) return;
    // the sign-in controls' messages are answered there, the reply going to the page they came from
    if (await this.signIn.handle(m, (r) => this.post(r, panel))) return;
    try {
      switch (m.type) {
        case 'ready': this.send(panel); break;
        case 'checkAll': this.checkAll(); break;   // not awaited: it ends by Check all's limit, and says so to the page
        case 'publish': await this.vscode.commands.executeCommand('agenticWorks.publishCompany'); break;   // note 822
        case 'select': break;                      // the page keeps its own selection (call 36): nothing here follows it
        case 'codexLogin':   // an older Agents part's codex row (R63)
          if (this.drew('codex') && this.running('agents')) await this.vscode.commands.executeCommand('perch.codexLogin', { device: m.device === true });
          break;
        case 'profile': await this.profileAction(m); break;
        case 'groupAction': await this.groupAction(m); break;
        case 'githubAccount': await this.githubAccount(m); break;
        case 'tool':
          if (isObject(m.message)) await this.agenticWorks.onToolsMessage(m.message, { reveal: () => this.open() });
          break;
        default: break;
      }
    } catch (err) {
      this.log(`Connections: ${m.type}: ${errorMessage(err)}`);
    }
  }

  drew(id) { return this.drawn.some((r) => r.id === id && r.state !== 'notRunning'); }

  // The row drawn with Connect Claude's control (R64), as pageRows marks it for the page too (connectClaude): the
  // walkthrough's profile's, or today's claude row; none while no profile is marked as the walkthrough's
  claudeRow() {
    const r = this.drawn.find((x) => x.connectClaude === true);
    return r ? r.id : null;
  }

  // A profile row's button (note 230, R56), run by Agents' perch.profileAction with the profile's id, while that row is
  // drawn and Agents runs; Add a profile… while Agents runs, with no id. Any other action, or a row not drawn, does nothing.
  async profileAction(m) {
    if (!this.running('agents')) return;
    if (m.action === 'add') { await this.vscode.commands.executeCommand('perch.profileAction', { action: 'add' }); return; }
    if (!PROFILE_ACTIONS.includes(m.action) || typeof m.id !== 'string' || !m.id || !this.drew(PROFILE + m.id)) return;
    await this.vscode.commands.executeCommand('perch.profileAction', { action: m.action, id: m.id });
  }

  // A group box's button, or the Due date of an account in it (note 232), run by Agents' perch.groupAction while Agents
  // runs, for a group drawn. Whatever came of it Agents is then asked again and the state sent, so the switch shows
  // what was kept. The drawn name goes along for the command's messages
  async groupAction(m) {
    const group = this.drawnGroups.find((g) => g.key === m.group);
    if (!this.running('agents') || !GROUP_ACTIONS.includes(m.action) || !group) return;
    const due = m.action === 'due';
    if (due && (typeof m.on !== 'boolean' || typeof m.id !== 'string' || !group.ids.includes(PROFILE + m.id))) return;
    try {
      await this.vscode.commands.executeCommand('perch.groupAction', { action: m.action, group: group.key, name: group.name, ...(due ? { id: m.id, on: m.on } : {}) });
    } finally { await this.readAfter('agents'); }
  }

  // A sign-in control's message is taken while the row it belongs to is drawn (call 35). One of a flow that runs is
  // taken whenever the flow runs, drawn or not, so the user can always stop it: GitHub's Copy code & open, Open GitHub
  // and Cancel while its sign-in runs; Teams' Copy code & open and Cancel while a Teams sign-in waits; Get a key's
  // Cancel while a key is being fetched. Any other message is the page's own (onMessage's switch).
  takes(m) {
    if (!HANDLED.includes(m.type)) return true;
    if (this.drew(m.type === 'agents' ? this.claudeRow() : CONTROL_ROW[m.type])) return true;
    const s = this.signIn;
    switch (m.type) {
      case 'githubCopyCode': case 'githubOpenPage': case 'githubCancel': return s.waiting('github');
      case 'teamsCopyCode': case 'teamsCancel': return s.waiting('teams') || s.ctx('chirp.signInCodeWaiting');
      case 'agents': return isObject(m.request) && m.request.type === 'cancelKey' && s.waiting('key');
      default: return false;
    }
  }

  // A button of an account's line, for an account of the GitHub row the page was sent: with no action its Sign In, gh's
  // Agentic Works' own sign-in, a VS Code account's Repos' (gannet.signIn); and Make Default ('default') or Remove
  // ('remove'), for one added to gh, while neither a sign-in nor another change of gh's accounts runs
  async githubAccount(m) {
    const row = this.drawn.find((r) => r.id === 'github');
    const account = row && row.state !== 'notRunning' ? row.accounts.find((a) => a.login === m.login && a.via === m.via) : null;
    if (!account) return;
    if (GITHUB_CHANGES.includes(m.action)) {
      if (account.role === 'added' && !this.agenticWorks.github) await this.signIn.changeGithub(m.action, account.login);
    } else if (m.action !== undefined) return;
    else if (account.via === 'gh') this.signIn.githubSignIn({ want: account.login });
    else if (this.running('repos')) await this.vscode.commands.executeCommand('gannet.signIn');
  }

  dispose() {
    this.disposed = true;
    this.signIn.dispose();
    for (const t of this.limits) this.timers.clear(t);
    this.limits.clear();
    for (const d of this.subs.splice(0)) d.dispose();
    if (this.panel) this.panel.dispose();
  }
}

module.exports = { Connections, CONNECTION_KEYS, VIEW_TYPE, stepsOff };
