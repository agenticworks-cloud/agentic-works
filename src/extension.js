'use strict';
// Agentic Works' entry point: starts each part under parts/ whose agenticWorks.<id>.enabled setting is on, with a context of its
// own; starts or stops a part when its setting changes; a part that throws at start is reported once and left off.
// Before a part is switched off it may say no (its confirmStop), which puts the switch back on. While a part is off,
// tabs VS Code brings back for it are closed, so they do not hang without a page; the part's own saved tab list,
// which it restores from when it starts, is left as it is. A part's views and commands show while its setting is on
// and its context key agenticWorks.<id>.failed is not set; Agentic Works sets that key from a failed start until the next good one.
const path = require('node:path');
const fs = require('node:fs');
const os = require('node:os');
const { randomBytes } = require('node:crypto');
const vscode = require('vscode');
const { readParts, partContext } = require('./parts');
const { Services } = require('./services');
const { SideBarMemory } = require('./sideBar');
const { companyFile, readCompany, companyEmailEnv, EMAIL_KEY } = require('./company');
const { syncAtStart, forgetCopy, plainUrls } = require('./companySource');
const { SETTINGS, installOf, allRecords, changeChoices, settingNow, noteChange, fromRecords, applyCompany, activityBarAtStart, stopSharedHelper } = require('./companyChoices');
const skills = require('./skills');
const skillChoices = require('./skillChoices');
const { Tools } = require('./tools');
const { filterShimPath } = require('./claudeMcp');
const { startCodeCommand: realStartCodeCommand, DEVICE_CODE_ENV } = require('./codeCommand');
const { createTimeOff } = require('./timeOff');
const { getToolsHtml } = require('./toolsPage');
const { watchContexts } = require('./contextWatch');
const { GetStarted } = require('./getStarted');
const { Connections, CONNECTION_KEYS } = require('./connections');
const { setCompanyGitAddress } = require('./gitIdentity');
const { GithubSignIn, signedInText, DEVICE_URL } = require('./githubSignIn');
const { readAccounts, signedInTo, changeAccount } = require('./ghAccounts');
const { dropWindowClassName } = require('./windowClass');
const { publishCompany } = require('./publishCommand');
const { offUntilTrusted, showNotice } = require('./off');
const { closeInstallNote } = require('./installNote');
const { createFullScreen } = require('./fullScreen');
const { createStrayPage } = require('./strayPage');
const { createKeyboard } = require('./keyboard');
const { createOneWindow } = require('./oneWindow');
const { createJoining } = require('../parts/repos/src/joining');
const { createJoinRecord } = require('../parts/repos/src/joinRecord');

const settingKey = (id) => `agenticWorks.${id}.enabled`;
const failedKey = (id) => `agenticWorks.${id}.failed`;
const FIRST_START_KEY = 'agenticWorks.firstStart.done';
// Agentic Works: Sign In to GitHub, when gh waits on a code that couldn't be read (the Get started page has its own words)
const GITHUB_NO_CODE = "Agentic Works couldn't read the sign-in code gh printed. gh may have copied it for you: open GitHub and paste it there. If that doesn't work, cancel and run gh auth login in a terminal.";
// A company's installer asks for Get started once, whatever the steps' state, by leaving this file (its first run on a
// laptop opens a new window for it). The first window to start claims it by renaming it away, so only one shows the page.
// Under the test harness (AGENTIC_WORKS_TEST_HARNESS_STRICT_GH), none but one a test names: a test never claims the
// home's (an installer's, waiting for the next window).
function getStartedRequestFile(env = process.env, home = os.homedir()) {
  if (env.AGENTIC_WORKS_GET_STARTED_REQUEST) return env.AGENTIC_WORKS_GET_STARTED_REQUEST;
  return env.AGENTIC_WORKS_TEST_HARNESS_STRICT_GH ? null : path.join(home, '.config', 'agentic-works', 'open-get-started');
}
// The file may hold {"terminalCwd": "<absolute folder>"}: the folder the installer was run in, where the terminal opens.
// Returns false (no request), or the request: { terminalCwd } when it names a folder that is there, else {}.
function claimGetStartedRequest() {
  const file = getStartedRequestFile();
  if (!file) return false;
  const claimed = `${file}.${process.pid}.${randomBytes(4).toString('hex')}`;
  try { fs.renameSync(file, claimed); } catch (_) { return false; }
  let request = {};
  try {
    const cwd = JSON.parse(fs.readFileSync(claimed, 'utf8')).terminalCwd;
    if (typeof cwd === 'string' && path.isAbsolute(cwd) && fs.statSync(cwd).isDirectory()) request = { terminalCwd: cwd };
  } catch (_) { /* empty, not JSON, or no such folder: the usual terminal */ }
  try { fs.unlinkSync(claimed); } catch (_) { /* gone already */ }
  return request;
}
// The parts' context keys the Get started page ticks on: VS Code cannot read one back, so Agentic Works notes their setContext
// (and chirp.signInCodeWaiting, a Teams code waiting, which it shows; perch.newTabReady, on which a first run's tab
// opens; perch.companySignInOpened, where the sign-in step's page opened, which it shows (note 821), and
// perch.companySignInCode, while that step is to ask for the code its page ends with (note 230); and the parts'
// change signals, <prefix>.connection, on which the Connections page asks the part again)
const WATCHED_CONTEXTS = ['kestrel.signedIn', 'perch.gatewayReady', 'perch.gatewayRefused', 'perch.claudeConnected', 'perch.skillPackChosen', 'chirp.signedIn', 'jay.signedIn',
  'perch.companySignedIn', 'chirp.signInCodeWaiting', 'perch.newTabReady', 'perch.companySignInOpened', 'perch.companySignInCode', ...CONNECTION_KEYS];
const PRS_VIEW_COMMAND = 'workbench.view.extension.kestrel';   // kestrel's panel view container id
// each side bar container, by the part that shows it (src/sideBar.js)
const SIDE_BAR_PARTS = { perch: 'agents', pigeon: 'email', jay: 'jira', gannet: 'repos', chirp: 'teams' };
// a workspaceState stand-in where VS Code gives none (tests' bare contexts): kept for the window only
const memoryState = () => { const m = new Map(); return { get: (k) => m.get(k), update: async (k, v) => { m.set(k, v); } }; };
const AGENTS_VIEW_COMMAND = 'workbench.view.extension.perch';  // Perch's activity-bar container id: opens the side bar on it
const isEnabled = (id) => vscode.workspace.getConfiguration('agenticWorks').get(`${id}.enabled`, true);
const errorText = (e) => (e && e.stack) || String(e);
const TOOLS_PANEL_TYPE = 'agenticWorks.tools';
const NO_TOOLS = 'Your company file lists no tools.';
// One argument for a POSIX shell: as it is when it is plainly safe, else in single quotes
const shellQuote = (a) => (/^[\w@%+=:,./-]+$/.test(a) ? a : `'${String(a).replace(/'/g, "'\\''")}'`);
const isWeb = (u) => typeof u === 'string' && /^https?:\/\//i.test(u);
// Whether this window's person is at another computer than the one Agentic Works runs on: VS Code in a browser, or over
// Remote-SSH. A window that a program opens here is out of their sight; a page opened through VS Code is in their browser
const elsewhere = () => !!vscode.env.remoteName || vscode.env.uiKind === vscode.UIKind.Web;

class AgenticWorks {
  // `makeTools`: for tests, a stand-in for Connect Your Tools' Tools (src/tools.js); `ghAccounts`: gh's accounts, as
  // src/ghAccounts.js reads them, or `ghLogins`: only the names it is signed in to, the first the one it uses (tests never
  // run this machine's gh: under AGENTIC_WORKS_TEST_HARNESS_STRICT_GH, set by the test stubs and `make test`, an Agentic
  // Works made with neither, nor spawnGh, throws; the name is one nobody sets by accident)
  // `spawnGh`: child_process.spawn for GitHub's sign-in (a fake in tests; under the same flag, the real one throws)
  // `syncSkills`: src/skills.js's pass, which copies Agentic Works' own skills and the company's into the home at each
  // start (a fake in tests; under the same flag, none runs: a test's company file, with no skills, would remove the
  // home's)
  // `gitAddress`: src/gitIdentity.js's setCompanyGitAddress, which writes to git's global config (a fake in tests; under
  // the same flag, the real one refuses)
  // `carryOver`: src/carryOver.js's step, which copies once, before the parts start, what the new version can't fetch
  // again from the old folders (a fake in tests; under the same flag, none runs)
  // `cleanUp`: src/cleanUp.js's step, which deletes the old folders once the parts have started, when nothing older is
  // installed or running (a fake in tests; under the same flag, none runs)
  // `readActivityBar`: src/publish.js's, which runs python on VS Code's state databases (a fake in tests; under the same
  // flag, none runs: it reads nothing); `spawnActivityBar`: child_process.spawn for the helper that writes the company's
  // activity bar once VS Code has exited (a fake in tests; under the same flag, the real one throws)
  // `keepSignIns`: src/keepSignIns.js's createKeepSignIns, which looks after the company's sign-ins that are kept in VS
  // Code's storage (note 140; a fake in tests; under the same flag, none is made)
  constructor(base, parts, output, { makeTools = (opts) => new Tools(opts), ghAccounts, ghLogins, spawnGh, startCodeCommand = realStartCodeCommand, syncSkills, gitAddress, carryOver, cleanUp, readActivityBar, spawnActivityBar, makeTimeOff = createTimeOff, keepSignIns } = {}) {
    if (!ghAccounts && !ghLogins && !spawnGh && process.env.AGENTIC_WORKS_TEST_HARNESS_STRICT_GH) throw new Error("Agentic Works: tests must stub ghLogins (activate(base, { ghLogins }))");
    this.base = base;
    this.output = output;
    this.install = installOf(base, { log: (l) => this.log(l) });   // whose record of the person's changes this is (note 822)
    this.services = new Services({ log: (l) => this.log(l) });   // what parts offer one another (note 320)
    this.makeTools = makeTools;
    this.startCodeCommand = startCodeCommand;   // the company's program for Teams' code page (a fake in tests)
    this.makeTimeOff = makeTimeOff;    // the company's program for days off (a fake in tests)
    this.codeHelper = null;            // that program while it runs for a tools row's code: { id, stop }
    this.spawnGh = spawnGh || (process.env.AGENTIC_WORKS_TEST_HARNESS_STRICT_GH
      ? () => { throw new Error('Agentic Works: tests must stub spawnGh (activate(base, { spawnGh }))'); }
      : require('node:child_process').spawn);
    // gh's accounts on github.com, [{ login, signedIn, active }], null while gh doesn't say; `old` on the one account of a
    // gh before 2.40, which the PRs tab and Repos can't use
    this.ghAccounts = ghAccounts || (ghLogins
      ? async () => (await ghLogins()).map((login, i) => ({ login, signedIn: true, active: i === 0 }))
      : async () => { const r = await readAccounts(this.spawnGh); return r.single ? r.accounts.map((a) => ({ ...a, old: true })) : r.accounts; });
    this.syncSkills = syncSkills || (process.env.AGENTIC_WORKS_TEST_HARNESS_STRICT_GH ? () => null : skills.syncSkills);
    this.carryOver = carryOver || (process.env.AGENTIC_WORKS_TEST_HARNESS_STRICT_GH ? () => null : require('./carryOver').carryOver);
    this.cleanUp = cleanUp || (process.env.AGENTIC_WORKS_TEST_HARNESS_STRICT_GH ? () => null : require('./cleanUp').cleanUp);
    this.readActivityBar = readActivityBar || (process.env.AGENTIC_WORKS_TEST_HARNESS_STRICT_GH ? async () => null : require('./publish').readActivityBar);
    this.spawnActivityBar = spawnActivityBar || (process.env.AGENTIC_WORKS_TEST_HARNESS_STRICT_GH
      ? () => { throw new Error('Agentic Works: tests must stub spawnActivityBar (activate(base, { spawnActivityBar }))'); }
      : require('node:child_process').spawn);
    this.gitAddress = gitAddress || (process.env.AGENTIC_WORKS_TEST_HARNESS_STRICT_GH
      ? async () => { throw new Error('Agentic Works: tests must stub gitAddress (activate(base, { gitAddress }))'); }
      : setCompanyGitAddress);
    this.keepSignIns = keepSignIns || (process.env.AGENTIC_WORKS_TEST_HARNESS_STRICT_GH ? () => null : require('./keepSignIns').createKeepSignIns);
    this.signIns = null;               // what it made, null where there is nothing to keep or to put back (offerSignIns)
    this.signInsOffer = null;
    this.github = null;                // GitHub's sign-in while it runs: { flow, add, done, asked } (startGithubSignIn)
    this.ghChange = null;              // one of gh's accounts being made its default, or removed (changeGithubAccount)
    this.getStarted = null;            // the Get started page's host (src/getStarted.js), made once startAll has begun
    this.connections = null;           // the Connections page's host (src/connections.js), made with its command
    this.tools = null;                 // made the first time Connect Your Tools (or a sign-in that uses it) needs it
    this.toolsPanel = null;
    this.toolsChecked = Promise.resolve();
    // id → { part, state: 'on'|'off'|'failed', failed, context, module, queue, closers, serializers }
    // `failed`: what agenticWorks.<id>.failed was last set to; `serializers`: the part's own, however it registered them
    this.parts = new Map(parts.map((part) => [part.id, {
      part, state: 'off', failed: false, context: null, module: null, queue: Promise.resolve(), closers: null, serializers: new Set(),
    }]));
    this.owners = new Map();           // webview type → its part's entry
    for (const e of this.parts.values()) for (const type of e.part.webviews) this.owners.set(type, e);
  }

  state(id) { return this.entry(id).state; }

  isEnabled(id) { return isEnabled(id); }

  entry(id) {
    const e = this.parts.get(id);
    if (!e) throw new Error(`Agentic Works: no part ${id}`);
    return e;
  }

  // Starts and stops of one part run one after another, in the order asked; one that fails is logged and does not
  // hold up the next. Once each has settled, onPartsChanged.
  queue(id, op) {
    const e = this.entry(id);
    const p = e.queue.then(() => op(e));
    e.queue = p.catch((err) => this.log(`${e.part.title}: a start or stop failed: ${errorText(err)}`))
      .then(() => this.onPartsChanged());
    return p;
  }

  // A part started, stopped or failed: the Get started page shows its steps or hides them, and the Connections page its
  // rows (a part just started is asked)
  onPartsChanged() {
    try {
      if (this.getStarted) this.getStarted.refresh();
    } catch (err) {
      this.log(`Agentic Works could not refresh its Get started page: ${errorText(err)}`);
    }
    try {
      if (this.connections) this.connections.changed();
    } catch (err) {
      this.log(`Agentic Works could not refresh its Connections page: ${errorText(err)}`);
    }
  }

  // VS Code closes the output channel as soon as it has called deactivate, while the parts and the keeper of the
  // sign-ins are still stopping, and a closed channel throws. A line that comes then is dropped, or the stop it tells
  // of would end the wait for all the others (stopAll, note 140)
  log(line) {
    try { this.output.appendLine(line); } catch (_) { /* its channel has been closed */ }
  }

  start(id) {
    return this.queue(id, async (e) => {
      if (e.state === 'on') return;
      const { part } = e;
      this.stopClosingTabs(e);           // the part registers its own serializers
      const context = partContext(this.base, part, this.services);
      e.context = context;
      try {
        e.module = require(path.join(part.dir, part.entry));
        await e.module.activate(context);
      } catch (err) {
        e.state = 'failed';
        this.log(`${part.title} could not start: ${errorText(err)}`);
        await this.release(e);
        this.closeRestoredTabs(e);
        await this.setFailed(e, true);
        vscode.window.showErrorMessage(`Agentic Works: ${part.title} could not start.`, 'Show Log').then((choice) => {
          if (choice === 'Show Log') this.output.show();
        });
        return;
      }
      e.state = 'on';
      if (e.failed) await this.setFailed(e, false);
    });
  }

  // `ask`: the user switched it off, so the part may say no first (the window closing asks nothing). No context key
  // is set: the setting itself hides the part's views, and a failed part stays marked until it starts.
  stop(id, { ask = false } = {}) {
    return this.queue(id, async (e) => {
      if (e.state === 'off') return;
      if (ask && e.state === 'on' && !(await this.confirmStop(e))) {
        await this.keepOn(e.part.id);
        return;
      }
      if (e.state === 'on') await this.release(e);
      e.state = 'off';
      this.closeRestoredTabs(e);
    });
  }

  // The part's confirmStop, if it has one; one that throws is logged and does not keep the part on.
  async confirmStop(e) {
    if (!e.module || typeof e.module.confirmStop !== 'function') return true;
    try {
      return (await e.module.confirmStop()) !== false;
    } catch (err) {
      this.log(`${e.part.title}: confirmStop threw, stopping anyway: ${errorText(err)}`);
      return true;
    }
  }

  // Puts agenticWorks.<id>.enabled back on at the scope where it was set to false (the workspace's, else the user's): the
  // value there is removed when the wider one (the user's, else the default) is already true, else set to true.
  async keepOn(id) {
    const config = vscode.workspace.getConfiguration('agenticWorks');
    const key = `${id}.enabled`;
    const set = config.inspect(key) || {};
    const T = vscode.ConfigurationTarget;
    const inWorkspace = set.workspaceValue !== undefined;
    const wider = inWorkspace && set.globalValue !== undefined ? set.globalValue : set.defaultValue;
    await config.update(key, wider === true ? undefined : true, inWorkspace ? T.Workspace : T.Global);
  }

  // While a part is off: a serializer for each of its webview types, closing a tab VS Code restores for it.
  closeRestoredTabs(e) {
    if (e.closers || this.closed) return;
    e.closers = [];
    for (const type of e.part.webviews) {
      try {
        e.closers.push(this.registerSerializer(type, { deserializeWebviewPanel: async (panel) => panel.dispose() }));
      } catch (err) {   // the part left one of its own registered
        this.log(`${e.part.title}: tabs of ${type} cannot be closed while it is off: ${errorText(err)}`);
      }
    }
  }

  stopClosingTabs(e) {
    for (const d of e.closers || []) d.dispose();
    e.closers = null;
  }

  // Every serializer a part registers is noted against the part that owns its webview type, so one it keeps
  // outside its subscriptions (or leaves behind when it throws) is still removed when it stops or fails. Agentic Works' own
  // tab closers go through VS Code's function directly. Where the function cannot be replaced, nothing is noted.
  // Each tab it gets back is watched for a page that VS Code draws over another group's (note 116), and followed for
  // whether it has the keyboard, as each new tab and side bar is (note 150).
  trackSerializers() {
    const w = vscode.window;
    const register = w.registerWebviewPanelSerializer;
    this.registerSerializer = (type, s) => register.call(w, type, s);
    const stray = createStrayPage({ vscode, log: (err) => this.log(`A restored page over another group's: ${errorText(err)}`) });
    const tracked = (type, s) => {
      const d = register.call(w, type, { deserializeWebviewPanel: (panel, state) => {
        stray.watch(panel);
        this.keyboard.watch(panel);
        return s.deserializeWebviewPanel(panel, state);
      } });
      const e = this.owners.get(type);
      if (e) e.serializers.add(d);
      return d;
    };
    try {
      w.registerWebviewPanelSerializer = tracked;
      this.untrackSerializers = () => { if (w.registerWebviewPanelSerializer === tracked) w.registerWebviewPanelSerializer = register; };
    } catch (err) {
      this.log(`Agentic Works cannot note the parts' webview serializers: ${errorText(err)}`);
    }
  }

  // Withdraws the part's services, disposes its subscriptions and serializers, each on its own, then calls its deactivate.
  async release(e) {
    const { part, context } = e;
    this.services.withdraw(part.id);   // first: its users hear of it while the part is still whole
    const serializers = [...e.serializers];
    e.serializers.clear();
    for (const d of [...(context ? context.subscriptions.splice(0) : []), ...serializers]) {
      try {
        if (d && typeof d.dispose === 'function') d.dispose();
      } catch (err) {
        this.log(`${part.title}: a disposable threw while stopping: ${errorText(err)}`);
      }
    }
    e.context = null;
    try {
      if (e.module && typeof e.module.deactivate === 'function') await e.module.deactivate();
    } catch (err) {
      this.log(`${part.title}: deactivate threw: ${errorText(err)}`);
    }
  }

  // A key that cannot be set is logged; what the part does goes on.
  setFailed(e, failed) {
    e.failed = failed;
    const key = failedKey(e.part.id);
    return Promise.resolve(vscode.commands.executeCommand('setContext', key, failed))
      .catch((err) => this.log(`${key} could not be set: ${errorText(err)}`));
  }

  // agenticWorks.company: a valid company file; agenticWorks.companyTools: valid, with at least one MCP server;
  // agenticWorks.companySignIn: valid, naming a sign-in profile (signIn: the walkthrough's sign-in step, note 821). A
  // key that cannot be set is logged, as setFailed does.
  /**
   * The company's skills copied, each the user hasn't turned off in the Skills list (src/skillChoices.js), and those
   * turned off removed. Its failure is logged; returns the pass's result, or null.
   */
  syncCompanySkills(list) {
    try {
      const { on, off } = skillChoices.split(list, skillChoices.readChoices());
      return this.syncSkills(on, { log: (l) => this.log(l), record: skills.RECORD, off });
    } catch (err) {
      this.log(`Skills: the pass failed: ${errorText(err)}`);
      return null;
    }
  }

  /**
   * The sidebar's switch for the company's skill catalog (the MCP server company.js marks skillCatalog), as
   * src/skillChoices.js now has it: Connect your tools takes it out of Claude Code or puts it back (Tools.applyCatalog).
   * Turned on and not connected (no token yet, or its check failing), the Connections page opens on Connect your tools.
   * Returns the row, or null with no catalog.
   */
  async applySkillCatalog() {
    if (!this.hasTools()) return null;
    const server = this.company.company.mcpServers.find((s) => s.skillCatalog);
    if (!server) return null;
    const row = await this.toolsNow().applyCatalog(server.id);
    const settled = row.state !== 'connected' && row.state !== 'checking' && row.state !== 'connecting';   // a check under way may pass
    if (skillChoices.catalogOn(server.id, skillChoices.readCatalogs()) && settled && this.connections) {
      this.connections.open({ row: 'tools' });
    }
    return row;
  }

  /**
   * The skill catalog's skills, for the Skills tab's tree (note 101): fetched by Connect your tools with the saved token,
   * which never leaves here (Tools.catalogList). null with no catalog that has a list; a failure as `{ error }`.
   */
  async skillCatalogList() {
    if (!this.hasTools() || !this.company.company.mcpServers.some((s) => s.skillCatalog && s.skillList)) return null;
    try { return await this.toolsNow().catalogList(); }
    catch (err) { return { error: String((err && err.message) || err) }; }
  }

  /**
   * The tools of the company's server that Codex tabs have too, got anew when they are due (Tools.refreshCodexList, note
   * 823): run by a Codex tab that wants them. The server as the company file has it by now, as the tab has read it: this
   * window may have started with an older one, or with none. Returns what Tools says; null with no such server.
   */
  async refreshCodexList() {
    const server = (this.companyNow().mcpServers || []).find((s) => s.codex);
    if (!server) return null;
    const r = await this.toolsNow().refreshCodexList(server);
    if (r && r.error) this.log(`The company's server for Codex tabs: its tools couldn't be got: ${r.error}`);
    return r;
  }

  setCompanyContexts() {
    const c = this.company;
    const keys = { 'agenticWorks.company': c.ok, 'agenticWorks.companyTools': c.ok && c.company.mcpServers.length > 0,
      'agenticWorks.companySignIn': c.ok && !!c.company.signIn };
    return Promise.all(Object.entries(keys).map(([key, value]) => Promise.resolve(vscode.commands.executeCommand('setContext', key, value))
      .catch((err) => this.log(`${key} could not be set: ${errorText(err)}`))));
  }

  // ---- Connect Your Tools: the company file's MCP servers, in a panel (src/toolsPage.js) driven through Tools

  hasTools() { return !!(this.company && this.company.ok && this.company.company.mcpServers.length > 0); }

  toolsNow() {
    if (!this.tools) {
      // a server the company file flags is registered with aw-mcp-filter in front of it (note 722): its shim is in
      // Agentic Works' global storage, where the Agents part writes it at each window start
      const globalStorage = this.base.globalStorageUri && this.base.globalStorageUri.fsPath;
      this.tools = this.makeTools({ company: this.company.company, onChange: (rows) => this.toolsChanged(rows),
        filterShim: filterShimPath({ globalStorage, platform: process.platform }) });
    }
    return this.tools;
  }

  // At each window start, once the parts have started (the Agents part writes the filter's shim at its start): the
  // entries Connect your tools wrote moved to the form the company file asks for now (Tools.moveEntries, note 722). A
  // registration pass, not a check; what fails is logged. Nothing with no servers, or with the window closing.
  moveToolEntries() {
    if (this.closed || !this.hasTools()) return;
    for (const line of this.toolsNow().moveEntries()) this.log(`Connect your tools: ${line}`);
  }

  // Every change: the rows to the pages, and agenticWorks.toolsConnected (the walkthrough step) to whether all are connected
  toolsChanged(rows) {
    this.postRows(rows);
    if (this.codeHelper) {
      const h = this.codeHelper;
      const r = rows.find((x) => x.id === h.id);
      if (!r || r.state !== 'connecting') this.stopCodeHelper();
    }
    if (this.getStarted) {
      this.getStarted.rows(rows);
      this.getStarted.refresh();
    }
    if (this.connections) this.connections.changed();
    const value = !!(this.tools && this.tools.allConnected());
    Promise.resolve(vscode.commands.executeCommand('setContext', 'agenticWorks.toolsConnected', value))
      .catch((err) => this.log(`agenticWorks.toolsConnected could not be set: ${errorText(err)}`));
  }

  postRows(rows) {
    if (!this.toolsPanel) return;
    Promise.resolve(this.toolsPanel.webview.postMessage({ type: 'rows', rows })).catch(() => { /* the panel just closed */ });
  }

  // One panel at a time; each time one opens, every row is checked. Resolves once that check is done.
  openTools() {
    const tools = this.toolsNow();
    if (this.toolsPanel) {
      this.toolsPanel.reveal();
      return this.toolsChecked;
    }
    const panel = vscode.window.createWebviewPanel(TOOLS_PANEL_TYPE, 'Connect Your Tools', vscode.ViewColumn.Active, { enableScripts: true, localResourceRoots: [] });
    this.toolsPanel = panel;
    const messages = panel.webview.onDidReceiveMessage((m) => this.onToolsMessage(m));
    panel.onDidDispose(() => {
      messages.dispose();
      if (this.toolsPanel === panel) this.toolsPanel = null;
    });
    panel.webview.html = getToolsHtml({ nonce: randomBytes(16).toString('hex'), cspSource: panel.webview.cspSource });
    this.toolsChecked = Promise.resolve().then(() => tools.checkAll())
      .catch((err) => this.log(`Connect Your Tools: the check failed: ${err && err.message}`));
    return this.toolsChecked;
  }

  // A message from the page (Connect Your Tools', or a row on Get started's, whose `reveal` shows that page for a
  // sign-in prompt). A row the page names that is no longer there is ignored. A token is handed to Tools only: never
  // logged, never sent back (the rows hold none).
  async onToolsMessage(m, { reveal } = {}) {
    const tools = this.tools;
    if (!tools || !m || typeof m.type !== 'string') return;
    if (m.type === 'ready') { this.postRows(tools.rows()); return; }
    const row = tools.rows().find((r) => r.id === m.id);
    if (!row) return;
    try {
      if (m.type === 'connect') await this.connectTool(row, { reveal });
      else if (m.type === 'token') await tools.saveToken(row.id, typeof m.token === 'string' ? m.token : '');
      else if (m.type === 'openPage') { if (isWeb(row.page)) await vscode.env.openExternal(vscode.Uri.parse(row.page)); }
      else if (m.type === 'copyAndOpen') await this.copyAndOpen(row);
      else if (m.type === 'replace') await tools.replaceRegistration(row.id);
      // not awaited: the sign-in waits on GitHub, up to the code's 15 minutes; it says how it went itself
      else if (m.type === 'githubSignIn') {
        if (row.action === 'githubSignIn') Promise.resolve(vscode.commands.executeCommand('agenticWorks.githubSignIn')).catch((err) => this.log(`GitHub sign-in: ${errorText(err)}`));
      }
    } catch (err) {
      this.log(`Connect Your Tools: ${row.name || row.id}: ${err && err.message}`);
    }
  }

  // The row's sign-in, by kind (each downloads the server's program first when it has an install and it's missing); a
  // tokenPage row's Connect checks the token already saved. An mcpTool row's prompt shows the page it is on: `reveal`,
  // else Connect Your Tools' panel.
  connectTool(row, { reveal } = {}) {
    const tools = this.tools;
    const show = reveal || (() => { if (this.toolsPanel) this.toolsPanel.reveal(); });
    if (row.kind === 'command') return tools.connectCommand(row.id, { runInTerminal: (argv) => this.runInTerminal(row.name || row.id, argv) });
    if (row.kind === 'mcpTool') return tools.connectMcpTool(row.id, { onPrompt: () => show() });
    if (row.kind === 'none') return tools.connectNone(row.id);
    return tools.connectChecked(row.id);
  }

  // A command sign-in, in a VS Code terminal named after the server; `closed` resolves when that terminal closes
  // (the shell exits once the command succeeds; one that fails stays open, to be read). `failed` resolves with the
  // exit code when the command exits with an error, where shell integration can tell; otherwise it never resolves
  // and closing the terminal ends the wait. Trying the sign-in again replaces the terminal of the last try. With the
  // company file's email section, the address the Get started page saved is in the terminal's environment (email.env),
  // never on its command line.
  runInTerminal(name, argv) {
    const c = this.company;
    const env = c && c.ok ? companyEmailEnv(c.company, this.base.globalState.get(EMAIL_KEY)) : {};
    this.signInTerminals = this.signInTerminals || new Map();
    const last = this.signInTerminals.get(name);
    if (last) last.dispose();
    const terminal = vscode.window.createTerminal(Object.keys(env).length ? { name, env } : { name });
    this.signInTerminals.set(name, terminal);
    let onFail = () => {};
    const failed = new Promise((resolve) => { onFail = resolve; });
    const ended = vscode.window.onDidEndTerminalShellExecution
      ? vscode.window.onDidEndTerminalShellExecution((e) => {
        if (e.terminal === terminal && typeof e.exitCode === 'number' && e.exitCode !== 0) onFail(e.exitCode);
      })
      : { dispose() {} };
    const closed = new Promise((resolve) => {
      const listener = vscode.window.onDidCloseTerminal((t) => {
        if (t !== terminal) return;
        listener.dispose();
        ended.dispose();
        if (this.signInTerminals.get(name) === terminal) this.signInTerminals.delete(name);
        resolve();
      });
    });
    terminal.show();
    terminal.sendText(`${argv.map(shellQuote).join(' ')} && exit`);
    return { terminal, closed, failed };
  }

  // A sign-in tool's prompt: the code to the clipboard, the link opened (either alone when that is all there is)
  async copyAndOpen(row) {
    const p = row.prompt;
    if (!p) return;
    if (p.code) await vscode.env.clipboard.writeText(p.code);
    // a row that shares Teams' token file: the company's own program shows the page, as on Get started
    if (p.code && isWeb(p.url) && this.openCodePageWithHelper(row, p)) return;
    if (isWeb(p.url)) await vscode.env.openExternal(vscode.Uri.parse(p.url));
  }

  // Teams' code page for a tools row that writes teams.signIn.tokenFile, through the company's teams.codeCommand (the URL
  // its last argument, the code in its environment only). Returns whether the program is (or already was) running for
  // this code; false leaves the browser to the caller. One at a time. Never the code in a log.
  openCodePageWithHelper(row, p) {
    const c = this.company && this.company.ok ? this.company.company : null;
    const argv = c && c.teams && c.teams.codeCommand;
    const file = vscode.workspace.getConfiguration('teams').get('signIn.tokenFile', '');
    if (!argv || typeof file !== 'string' || !file || !this.tools || this.tools.rowForTokenFile(file) !== row.id) return false;
    if (this.codeHelper && this.codeHelper.id === row.id && this.codeHelper.code === p.code) return true;
    this.stopCodeHelper();
    const env = { ...process.env, ...companyEmailEnv(c, this.base.globalState.get(EMAIL_KEY)), [DEVICE_CODE_ENV]: p.code };
    const run = this.startCodeCommand([...argv, p.url], { env });
    const h = { id: row.id, code: p.code, stop: run.stop };
    this.codeHelper = h;
    this.log(`Connect Your Tools: ${row.name || row.id}: the company's program opens Microsoft's sign-in code page`);
    run.done.then((r) => {
      if (this.codeHelper === h) this.codeHelper = null;
      if (r.stopped || r.code === 0 || r.code === 2) return;
      this.log(`Connect Your Tools: the company's program for the code page ${r.error ? `could not be started (${r.error})` : `ended with ${r.signal || `code ${r.code}`}`}; Microsoft's page opens in the browser`);
      return vscode.env.openExternal(vscode.Uri.parse(p.url));
    }).catch(() => { /* no browser: the code is on the clipboard */ });
    return true;
  }

  // The company's program for days off (teams.timeOff), offered to the Teams part by name, as parts offer one another
  // things: its calendar shows Time off only when there is one. page: the company's own page for asking, where the
  // program's windows would be out of sight
  offerTimeOff() {
    const c = this.company.ok ? this.company.company : null, t = c && c.teams && c.teams.timeOff;
    if (!t) return;
    const program = this.makeTimeOff({ name: t.name, command: t.command, env: () => ({ ...process.env, ...companyEmailEnv(c, this.base.globalState.get(EMAIL_KEY)) }), log: (l) => this.log(l) });
    this.services.offer('agenticWorks', 'timeOff', { name: program.name, page: elsewhere() ? t.page : undefined, ask: (q) => program.ask(q) });
    this.base.subscriptions.push({ dispose: () => program.dispose() });
  }

  // A tool whose sign-in shows a window here (connect.screen) and that isn't signed in: a person at another computer
  // couldn't do its step, so it is left out of this window (note 314)
  leaveOutUnseen() {
    if (!this.company.ok || !elsewhere()) return;
    const { company } = this.company, unseen = company.mcpServers.filter(({ connect }) => connect.screen && !fs.existsSync(connect.doneWhen.file));
    for (const s of unseen) this.log(`${s.name} isn't offered in this window: its sign-in shows a window on this computer, and the person is at another`);
    company.mcpServers = company.mcpServers.filter((s) => !unseen.includes(s));
  }

  // The keeper of the company's sign-ins (note 140), offered to the parts by name: the Jira part asks it for a token,
  // and the Agents part has its switch in the sidebar. Where it can't be made there is none, and the parts start all
  // the same
  offerSignIns() {
    try {
      const made = this.keepSignIns({ vscode, context: this.base, company: this.company.ok ? this.company.company : null, log: (l) => this.log(l) });
      if (!made) return;
      this.signInsOffer = this.services.offer('agenticWorks', 'signIns', made.service);
      this.signIns = made;
    } catch (err) {
      this.log(`Sign-ins: they can't be kept in VS Code now: ${(err && err.message) || err}`);
    }
  }

  // One of its steps: begin, settingChanged or stop. One that fails holds nothing up, and is a line in the log without
  // its error's own words, which may quote what is in a file
  async askSignIns(step, ...args) {
    try {
      if (this.signIns) await this.signIns[step](...args);
    } catch (err) {
      this.log(`Sign-ins: ${step} failed (${(err && (err.code || err.name)) || 'no code'})`);
    }
  }

  stopCodeHelper() {
    const h = this.codeHelper;
    this.codeHelper = null;
    if (h) h.stop();
  }

  // The walkthrough's Teams and Jira buttons: with a company file, a tools row that writes the part's token file
  // (<part>.signIn.tokenFile) signs in in the panel, and the part picks the file up; else the part's own sign-in.
  // `panel: false` (the Get started page, which shows the row itself): the row signs in without opening the panel.
  // `args`: for the part's own sign-in (the Get started page's { inPlace: true } for chirp.signIn).
  // `force`: a row that reads connected signs in again (a part can be signed out while the tool that keeps its token
  // file still reads connected). `reveal`: the page to bring forward after the tool's sign-in, in place of Get started.
  async toolSignIn(section, fallback, { panel = true, args = [], force = false, reveal } = {}) {
    const file = vscode.workspace.getConfiguration(section).get('signIn.tokenFile', '');
    const id = this.hasTools() && typeof file === 'string' && file ? this.toolsNow().rowForTokenFile(file) : null;
    if (!id) return vscode.commands.executeCommand(fallback, ...args);
    if (panel) await this.openTools();
    const row = this.tools.rows().find((r) => r.id === id);
    if (!row || (row.state === 'connected' && !force)) return undefined;
    try {
      await this.connectTool(row, reveal ? { reveal } : panel ? {} : { reveal: () => { if (this.getStarted) this.getStarted.reveal(); } });
    } catch (err) {
      this.log(`Connect Your Tools: ${row.name || row.id}: ${err && err.message}`);
    }
    return undefined;
  }

  // GitHub's sign-in, with no terminal (src/githubSignIn.js): gh's device sign-in over HTTPS, its one-time code for the
  // page it was begun on (or, from the command, a notification), then git set up to use it, or gh set back to the account
  // it used. It is for the account gh uses; or for another than those gh has (`add`), or for one of these (`want`; note
  // 110, "GitHub accounts"). One at a time: asked again while it runs, the same one, but one that adds an account takes
  // the place of any other that waits, whose code is for another account. Once it ends the PRs part looks for the new
  // login (not at its next 30 s retry) and the pages hear how it went
  startGithubSignIn({ add = false, want = '' } = {}) {
    const running = this.github;
    if (running && (running.add || !add)) return running;
    if (running) running.flow.cancel();
    let shown;
    // what the person is asked for first: { code } with gh's code, or with none when gh waits on a code that couldn't
    // be read (phase nocode); null when the sign-in ends before either
    const asked = new Promise((resolve) => { shown = resolve; });
    const flow = new GithubSignIn({
      spawn: this.spawnGh, add, want,
      onUpdate: (st) => {
        if (st.phase === 'code') shown({ code: st.code });
        else if (st.phase === 'nocode') {
          // gh's own lines are never logged (one of them holds the code): only that this happened
          this.log("GitHub sign-in: gh showed GitHub's page but no code that could be read; has gh changed its wording?");
          shown({ code: null });
        }
        if (this.getStarted) this.getStarted.refresh();
        if (this.connections) this.connections.changed();
      },
    });
    const g = { flow, add, asked };
    this.github = g;
    // not beside the sign-in it takes the place of, nor beside a change of gh's accounts: once that is over
    const before = running ? running.done : this.ghChange;
    g.done = (before ? before.then(() => flow.run()) : flow.run()).then((r) => {
      shown(null);
      if (this.github === g) this.github = null;
      if (r.ok) this.log(`GitHub sign-in: done${r.gitSetUp ? '' : '; gh auth setup-git failed'}`);
      else if (!r.cancelled) this.log(`GitHub sign-in: ${r.error}`);
      this.refreshGithub();
      if (this.getStarted) this.getStarted.githubDone(r);
      if (this.connections) this.connections.githubDone(r);
      return r;
    });
    if (this.getStarted) this.getStarted.refresh();
    if (this.connections) this.connections.changed();
    return g;
  }

  // Pull Requests and Repos read gh's accounts again now, and what each of them sees
  refreshGithub() {
    Promise.resolve(vscode.commands.executeCommand('kestrel.refresh')).catch(() => { /* the PRs part is off */ });
    if (this.parts.has('repos') && this.state('repos') === 'on') Promise.resolve(vscode.commands.executeCommand('gannet.refresh')).catch(() => { /* Repos stopped */ });
  }

  // One of gh's accounts made its default (`what`: 'default') or signed out of gh on this computer ('remove'), from the
  // Connections page (note 110, "GitHub accounts"): '', or why it couldn't be. One at a time, and none while a sign-in
  // runs: a gh writes back all it read as it started, so of two at once one would undo the other. It lasts until the
  // pages have the new list, so that a button of an account just gone can't be pressed
  async changeGithubAccount(what, login) {
    if (this.github || this.ghChange) return 'gh is busy with another account';
    const change = changeAccount(this.spawnGh, what, login).then(async (why) => {
      if (why) this.log(`GitHub: ${login} couldn't be ${what === 'remove' ? 'removed from gh' : "made gh's default"}: ${why}`);
      else if (what === 'remove') this.refreshGithub();
      await Promise.all([this.getStarted, this.connections].filter(Boolean).map((page) => page.signIn.readLogins()));
      this.ghChange = null;
      if (this.connections) this.connections.changed();
      return why;
    });
    this.ghChange = change;
    if (this.connections) this.connections.changed();
    return change;
  }

  // The code to the clipboard and GitHub's device page in the browser (only GitHub's own page)
  async copyGithubCode() {
    const c = this.github && this.github.flow.state.code;
    if (!c) return;
    await vscode.env.clipboard.writeText(c.userCode);
    const url = c.verificationUri.startsWith(DEVICE_URL) ? c.verificationUri : DEVICE_URL;
    await vscode.env.openExternal(vscode.Uri.parse(url));
  }

  // GitHub's device page alone, while gh waits on a code that couldn't be read here: the clipboard is left as it is,
  // since gh may have put the code there (it does from 2.101, where it can). Only once gh has shown that page (a
  // code read after all, while the notification was up, changes nothing: the page still opens).
  async openGithubPage() {
    if (!this.github || !['nocode', 'code'].includes(this.github.flow.state.phase)) return;
    await vscode.env.openExternal(vscode.Uri.parse(DEVICE_URL));
  }

  cancelGithubSignIn() { if (this.github) this.github.flow.cancel(); }

  // Every failed key false first (one can be left from before an extension host restart); a part that fails sets
  // its own true after that. The parts start side by side: one whose activate never ends holds up none of the
  // others. The parts' setContext calls for WATCHED_CONTEXTS are noted from before the first starts (this.contexts).
  // Nothing here is awaited before the parts' activate calls, so each part registers its serializers before
  // VS Code restores its tabs, as it does when it is an extension of its own.
  async startAll() {
    this.keyboard = createKeyboard({ vscode, log: (err) => this.log(`The keyboard in a page: ${errorText(err)}`) });
    this.trackSerializers();
    this.contexts = watchContexts(vscode.commands, WATCHED_CONTEXTS, { log: (l) => this.log(l) });
    // the Connections page hears every key: a part's change signal asks that part again, a sign-in draws the page again
    this.contexts.onChange((key) => { if (this.connections) this.connections.partChanged(key); });
    const keys = [...this.parts.values()].map((e) => this.setFailed(e, false));
    const starts = [];
    for (const [id, e] of this.parts) {
      if (isEnabled(id)) starts.push(this.start(id));
      else this.closeRestoredTabs(e);
    }
    await Promise.allSettled([...keys, ...starts]);
  }

  // Agentic Works' very first activation: once the parts have started, the bottom panel opens the PRs tab (closed on a
  // fresh profile) and then a terminal, the Get started page in the editor, and last the side bar on Perch's view (a fresh window
  // may have it closed, and with the activity bar on top its icons go with it). Then agenticWorks.firstStart.done is recorded,
  // whatever happened: a part that is off or failed, or a command that fails, is not retried later.
  // Later starts, while the walkthrough has a step neither done nor Not Now'd, open the page and the Perch view again:
  // the page isn't restored when VS Code restarts, and an empty window starts with the side bar hidden (Sean, 0.5.8).
  // Once the walkthrough is finished on this machine (src/getStarted.js, finishedFile), no start opens the page by
  // itself, a first one in another app or profile included; an installer's request still does (Sean, 2026-12-13).
  async firstStart() {
    const first = !this.base.globalState.get(FIRST_START_KEY);
    const requested = claimGetStartedRequest();
    let finished = false;
    try {
      finished = this.getStarted.finishedAtStart();
    } catch (err) {
      this.log(`Agentic Works could not read whether Get started is finished: ${errorText(err)}`);
    }
    if (!first && !requested) {
      if (finished) return;
      let left = false;
      try { left = this.getStarted.unfinished(); } catch (err) { this.log(`Agentic Works could not read the Get started steps: ${errorText(err)}`); }
      if (!left) return;
    }
    const open = async (what, run) => {
      try {
        await run();
      } catch (err) {
        this.log(`Agentic Works could not open ${what} ${first ? 'on its first start' : 'to finish Get started'}: ${errorText(err)}`);
      }
    };
    const on = (id) => this.parts.has(id) && this.state(id) === 'on';
    if (first && on('pullRequests')) await open('the PRs tab', () => vscode.commands.executeCommand(PRS_VIEW_COMMAND));
    // a terminal, so the bottom panel shows one: VS Code remembers the panel per window and folder, and a fresh one may
    // start with it closed (Sean, 2026-11-27). Opened after the PRs tab, so the panel ends on Terminal, PRs beside it.
    // and on a company installer's first run too (the request file), however finished the walkthrough is (Sean, 2026-11-27)
    // in the folder the installer ran in, when the request names one (Sean, 2026-11-27: "can it be the original directory?")
    if (requested && requested.terminalCwd) await open('a terminal', () => vscode.window.createTerminal({ cwd: requested.terminalCwd }).show());
    else if (first || requested) await open('a terminal', () => vscode.commands.executeCommand('workbench.action.terminal.focus'));
    if (requested || !finished) await open('its Get started page', () => this.getStarted.open());
    if (requested) this.getStarted.firstRun();   // a Claude tab, empty, once the profile new tabs start on can run
    // last: opened first, the side bar ended on Explorer in a fresh window (installer run, 2026-11-24)
    if (on('agents')) {
      this.openedPerch = true;   // the side bar's last view isn't opened after it (SideBarMemory.restore)
      await open('the Perch view', () => vscode.commands.executeCommand(AGENTS_VIEW_COMMAND));
    }
    if (!first) return;
    try {
      await this.base.globalState.update(FIRST_START_KEY, true);
    } catch (err) {
      this.log(`Agentic Works could not record its first start: ${errorText(err)}`);
    }
  }

  // What the company file sets: nothing without one (or with one that can't be used), and Agentic Works' own defaults apply
  companyValues() { return this.company && this.company.ok ? this.company.company : {}; }

  // ... and by now: another browser on the same settings may have started since with a newer file, and written its values,
  // which are nobody's change. A file that can't be used for the moment: what it said at this start
  companyNow() {
    const read = readCompany(companyFile());
    return read.ok ? read.company : this.companyValues();
  }

  // The person's changes to the settings the company file also sets, recorded so a newer company file never takes
  // them back (companyChoices). A failure here is logged and goes no further.
  noteCompanyChoices(event) {
    try {
      const keys = SETTINGS.filter((key) => event.affectsConfiguration(key));
      if (keys.length === 0) return;
      const company = this.companyNow();
      changeChoices(this.install, (data) => {
        for (const key of keys) {
          const { value, byDefault } = settingNow(vscode.workspace.getConfiguration(), key);
          noteChange(data, key, value, company, byDefault);
        }
      });
    } catch (err) {
      this.log(`Company choices: a change could not be recorded: ${errorText(err)}`);
    }
  }

  // At start, with or without a company file: a change the person made in another install, where the setting has it here
  // too, is theirs here (fromRecords). Then, with a company file, its values go to the settings they have not changed.
  async applyCompanyValues() {
    try {
      const company = this.companyValues();
      const now = (key) => settingNow(vscode.workspace.getConfiguration(), key);
      const record = (change) => changeChoices(this.install, change);
      record((data) => fromRecords(data, company, now, allRecords, this.install.userDir));
      await applyCompany(record, company, {
        current: (key) => now(key).value,
        update: (key, value) => vscode.workspace.getConfiguration().update(key, value, vscode.ConfigurationTarget.Global),
      });
    } catch (err) {
      this.log(`Company choices: the company file's values could not be applied: ${errorText(err)}`);
    }
  }

  // At start, after the settings: the activity bar (note 822), read from VS Code's state database for the profile this
  // window is on. The person's change is recorded; with none, a company bar other than the one shown is handed to
  // src/activity-bar.py, detached, which writes it once VS Code's main process (this extension host's parent) has
  // exited: VS Code writes that database from memory when it exits. Nothing read (no python3, no database): nothing
  // happens. A failure is logged, never shown.
  async applyActivityBar() {
    try {
      if (process.platform === 'win32') return;
      const { lock: lockFile } = this.install;
      await stopSharedHelper();
      let db;   // where the bar was read is where it is written
      await activityBarAtStart((change) => changeChoices(this.install, change), this.companyValues(), {
        read: async () => {
          const found = await this.readActivityBar(this.install);
          if (!found) return null;
          db = found.db;
          return found.bar;
        },
        // `current`, the bar as read now: another bar by the time VS Code has exited is the person's change, kept
        spawn: (wanted, current) => {
          const script = path.join(__dirname, 'activity-bar.py');
          const child = this.spawnActivityBar('python3', ['-I', script, 'apply', db, JSON.stringify(wanted),
            '--after-pid', String(process.ppid), '--lock', lockFile, '--expect', JSON.stringify(current)],
          { detached: true, stdio: 'ignore' });
          child.on('error', (err) => this.log(`Activity bar: the helper could not run: ${errorText(err)}`));
          child.unref();
          return child.pid;
        },
        lockFile,
      });
    } catch (err) {
      this.log(`Activity bar: the company's could not be set: ${errorText(err)}`);
    }
  }

  onConfigChange(event) {
    if (this.closed) return;           // Agentic Works is stopping: a change now starts nothing
    this.noteCompanyChoices(event);
    this.askSignIns('settingChanged', event);
    for (const id of this.parts.keys()) {
      if (!event.affectsConfiguration(settingKey(id))) continue;
      // a failure is already in the output channel (queue)
      (isEnabled(id) ? this.start(id) : this.stop(id, { ask: true })).catch(() => {});
    }
  }

  // The window closing: every part is released (a stop sets no context key, so nothing waits on VS Code's main
  // thread), and no serializer is left behind.
  async stopAll() {
    this.closed = true;
    this.cancelGithubSignIn();
    if (this.getStarted) this.getStarted.dispose();
    if (this.connections) this.connections.dispose();
    this.stopCodeHelper();
    if (this.tools) this.tools.dispose();
    if (this.toolsPanel) this.toolsPanel.dispose();
    // the keeper of the sign-ins is asked first, and side by side with the parts: VS Code gives an extension about 5 s
    // in all, and a sign-in that is just being renewed has to reach its file in that time; as gh has to be set back to the
    // account it used, when GitHub has just signed another in
    await Promise.all([this.askSignIns('stop'), this.github && this.github.done.catch(() => {}), ...[...this.parts.keys()].map((id) => this.stop(id))]);
    if (this.signInsOffer) this.signInsOffer.dispose();
    for (const e of this.parts.values()) this.stopClosingTabs(e);
    if (this.untrackSerializers) this.untrackSerializers();
    if (this.keyboard) this.keyboard.dispose();
    if (this.contexts) this.contexts.dispose();
  }
}

let agenticWorks = null;
// set by deactivate: an activate still waiting on the company's location then starts nothing
let closed = false;
let off = null;   // in a folder VS Code doesn't trust: what src/off.js does until it does
let oneWindow = null;   // what has a company's window on the workspace file in its folder (src/oneWindow.js, note 151)

// an editor tab had the focus's group
const editorActive = () => { try { return !!vscode.window.tabGroups.activeTabGroup.activeTab; } catch (_) { return false; } };

// the words Edit and Preview in a Markdown file's tab row (docs/notes/105-markdown.md): VS Code's own switch of the
// same tab between the rendered page and the text. It came with 1.119; a VS Code without it gets the older command
// nearest to it: the text editor in the same tab, and the preview in a tab of its own. Only that command missing
// means an older VS Code; any other failure is the command's own to report. Returns the two registrations: they work in
// a folder VS Code doesn't trust too, where Agentic Works' default still opens the rendered page (src/off.js)
function markdownCommands() {
  const orOlder = (id, older) => async () => {
    try {
      await vscode.commands.executeCommand(id);
    } catch (err) {
      if (!err || err.message !== `command '${id}' not found`) throw err;
      await vscode.commands.executeCommand(older);
    }
  };
  return [
    vscode.commands.registerCommand('agenticWorks.markdownEdit', orOlder('markdown.reopenAsSource', 'workbench.action.reopenTextEditor')),
    vscode.commands.registerCommand('agenticWorks.markdownPreview', orOlder('markdown.reopenAsPreview', 'markdown.showPreview')),
  ];
}

function outputChannel(context) {
  const output = vscode.window.createOutputChannel('Agentic Works');
  context.subscriptions.push(output);
  return output;
}

// Starts Agentic Works in this window, and returns its object for the tests (activate gives VS Code nothing).
// `options`: `output`, activate's output channel; and for tests, Agentic Works' constructor options, and the Connections
// page's clock and timers (`now`, `timers`; VS Code passes the context alone)
function start(context, options = {}) {
  dropWindowClassName();  // the dock: the launcher's name for its windows, gone before Agentic Works starts anything
  const output = options.output || outputChannel(context);
  const r = new AgenticWorks(context, readParts(context.extensionPath), output, options);
  agenticWorks = r;
  context.subscriptions.push(vscode.workspace.onDidChangeConfiguration((e) => r.onConfigChange(e)));
  // Agentic Works' own, whatever parts are on: the Settings page filtered to this extension's switches and the parts' settings
  context.subscriptions.push(vscode.commands.registerCommand('agenticWorks.openSettings', () => vscode.commands.executeCommand('workbench.action.openSettings', '@ext:agenticworks.agentic-works')));
  context.subscriptions.push(...markdownCommands());
  // a picture's Full Screen, and the way back (note 115)
  const full = createFullScreen({ vscode, log: (e) => output.appendLine(`Full screen: ${errorText(e)}`) });
  context.subscriptions.push(full, vscode.commands.registerCommand('agenticWorks.enterFullScreen', () => full.enter()),
    // the button's, and the key's: with a key, VS Code writes it beside the button's words, over a second line
    ...['agenticWorks.exitFullScreen', 'agenticWorks.escFullScreen'].map((id) => vscode.commands.registerCommand(id, () => full.leave())));
  // the Get started page (the walkthrough stays on VS Code's Welcome page), at a step when one is asked for ({ step }:
  // the Agents part's Open Get Started, from its warning that no company email is saved; note 821)
  context.subscriptions.push(vscode.commands.registerCommand('agenticWorks.getStarted', (opts) => {
    r.getStarted.open({ step: opts && typeof opts.step === 'string' ? opts.step : undefined });
  }));
  // Agentic Works: Connections (docs/notes/110-connections.md), at a row when a part's view links to one ({ row }); its
  // host made with it, before the parts start: a part looks for the command when it first links to it
  r.connections = new Connections({ agenticWorks: r, vscode, log: (l) => r.log(l), now: options.now, timers: options.timers });
  context.subscriptions.push(vscode.commands.registerCommand('agenticWorks.connections', (opts) => { r.connections.open(opts); }));
  // the walkthrough's codebase-search step: on (never off, unlike Agents: Toggle Codebase Search), or left off
  context.subscriptions.push(vscode.commands.registerCommand('agenticWorks.codebaseSearchOn', async () => {
    if (vscode.workspace.getConfiguration('agents').inspect('codebaseIndex.enabled')?.globalValue === true) {
      vscode.window.showInformationMessage('Codebase search is already on.');
      return;
    }
    // Perch's toggle also checks for a Python that can run it, and says so
    await vscode.commands.executeCommand('perch.codebaseIndex.toggle');
  }));
  context.subscriptions.push(vscode.commands.registerCommand('agenticWorks.codebaseSearchNotNow', () => {}));
  // the walkthrough's Connect Claude step, left for now: its completion event; the step is also done once Claude is connected (perch.claudeConnected)
  context.subscriptions.push(vscode.commands.registerCommand('agenticWorks.connectClaudeNotNow', () => {}));
  // the walkthrough's company sign-in step (note 821): the Agents part signs the company's sign-in profile in and says
  // how it went (the Get started page's step asks it quietly, and says that itself); left for now: its completion
  // event. The step is also done once that profile is signed in (perch.companySignedIn).
  context.subscriptions.push(vscode.commands.registerCommand('agenticWorks.companySignIn', () => vscode.commands.executeCommand('perch.companySignIn')));
  context.subscriptions.push(vscode.commands.registerCommand('agenticWorks.companySignInNotNow', () => {}));
  // Connect your tools (the walkthrough's step, shown with a company file that lists servers): the panel, or a note
  context.subscriptions.push(vscode.commands.registerCommand('agenticWorks.connectTools', () => {
    if (!r.hasTools()) return vscode.window.showInformationMessage(NO_TOOLS);
    r.openTools();
    return undefined;
  }));
  context.subscriptions.push(vscode.commands.registerCommand('agenticWorks.toolsNotNow', () => {}));
  context.subscriptions.push(vscode.commands.registerCommand('agenticWorks.teamsSignIn', (opts) => r.toolSignIn('teams', 'chirp.signIn', { force: !!opts && opts.force === true })));
  context.subscriptions.push(vscode.commands.registerCommand('agenticWorks.jiraSignIn', (opts) => r.toolSignIn('jira', 'jay.signIn', { force: !!opts && opts.force === true })));
  // the walkthrough's first step: the Claude tab first start opened (Agents' own Open: the last tab, or a picker)
  context.subscriptions.push(vscode.commands.registerCommand('agenticWorks.goToClaude', () => vscode.commands.executeCommand('perch.open')));
  // The Agents part's new tabs, with what they are given (a { fill } is typed in the new tab) and what they answer: the
  // Connect Claude form's New tab, and a company installer's first run's tab. Beside the page each is as wide as VS Code
  // makes it: at 30%, as it was, a chat's Send button was out of sight (Sean, 2026-12-29, to my proposal).
  context.subscriptions.push(vscode.commands.registerCommand('agenticWorks.newClaudeTab', (...spec) => vscode.commands.executeCommand('perch.newClaude', ...spec)));
  context.subscriptions.push(vscode.commands.registerCommand('agenticWorks.newCodexTab', (...spec) => vscode.commands.executeCommand('perch.newCodex', ...spec)));
  // a company installer's first run, with gateway.openTabOnTalk (src/getStarted.js): a Claude tab on the profile new
  // tabs start on, once it can run, an open one shown rather than another opened (perch.openFirstTab, note 821)
  context.subscriptions.push(vscode.commands.registerCommand('agenticWorks.openFirstTab', (...spec) => vscode.commands.executeCommand('perch.openFirstTab', ...spec)));
  // the PRs part reads the logins the GitHub CLI holds; signing in is gh's own, without a terminal (startGithubSignIn).
  // Already signed in, it says so first and offers another account, which the Connections page adds while it has GitHub's
  // row. From here (the Command Palette, Connect Your Tools) the code comes in a notification with Copy Code & Open
  // GitHub; the Get started page shows its own. Its Cancel is this sign-in's alone: VS Code leaves the notification up,
  // though another sign-in may have taken this one's place.
  context.subscriptions.push(vscode.commands.registerCommand('agenticWorks.githubSignIn', async () => {
    let add = false;
    if (!r.github) {
      const logins = signedInTo(await Promise.resolve().then(() => r.ghAccounts()).catch(() => null));
      if (logins.length) {
        const ANOTHER = 'Add Another Account';
        const pick = await vscode.window.showInformationMessage(`GitHub is signed in as ${logins.join(', ')}.`, ANOTHER);
        if (pick !== ANOTHER) return;
        if (r.connections.canPick('github')) { r.connections.open({ row: 'github', add: true }); return; }
        add = true;
      }
    }
    const g = r.startGithubSignIn({ add });
    const asked = await g.asked;
    const CANCEL = 'Cancel';
    if (asked && asked.code) {
      const COPY = 'Copy Code & Open GitHub';
      const pick = await vscode.window.showInformationMessage(`Your GitHub sign-in code is ${asked.code.userCode}. Enter it on GitHub in your browser.`, COPY, CANCEL);
      if (pick === COPY) await r.copyGithubCode();
      else if (pick === CANCEL) g.flow.cancel();
    } else if (asked) {
      // gh waits on a code that couldn't be read here (to 1.1.13 nothing was said, for the code's 15 minutes)
      const OPEN = 'Open GitHub';
      const pick = await vscode.window.showInformationMessage(GITHUB_NO_CODE, OPEN, CANCEL);
      if (pick === OPEN) await r.openGithubPage();
      else if (pick === CANCEL) g.flow.cancel();
    }
    const result = await g.done;
    if (result.ok) vscode.window.showInformationMessage(signedInText(result) || 'Signed in to GitHub.');
    else if (!result.cancelled) vscode.window.showErrorMessage(result.error);
  }));
  // agenticWorks.companySource cleared: the copy taken from it goes, so company.json is read again (company.js, shared
  // with Agents, can't read settings); a failure is logged and the copy stays
  try {
    if (!String(vscode.workspace.getConfiguration('agenticWorks').get('companySource', '') || '').trim()) {
      const line = forgetCopy({ home: os.homedir() });
      if (line) r.log(line);
    }
  } catch (err) {
    r.log(`The company file's copy could not be removed: ${errorText(err)}`);
  }
  // the company file, read before the parts start; a file that is there but invalid is logged once, as is each value
  // it drops (its notes)
  const file = companyFile();
  r.company = readCompany(file);
  if (!r.company.ok && !r.company.missing) r.log(`${file} is not a valid company file: ${r.company.error}`);
  if (r.company.ok) for (const note of r.company.notes || []) r.log(`${file}: ${note}`);
  r.leaveOutUnseen();
  r.companySync = companySyncState(r, options);
  r.offerTimeOff();
  // the company file's values for the settings the person has not changed; not awaited (it logs its own failure).
  // The activity bar's comes once the start is ready (below): its python read may take up to 10 s
  r.companyApplied = r.applyCompanyValues();
  // Agentic Works' own skills, copied at every start, with a company file or without one
  try {
    r.ownSkills = r.syncSkills(skills.ownSkills(context.extensionPath), { log: (l) => r.log(l), record: skills.OWN_RECORD, beginFrom: skills.OLD_OWN_RECORD, gone: 'no longer shipped with Agentic Works' });
  } catch (err) {
    r.log(`Skills: the pass for Agentic Works' own failed: ${errorText(err)}`);
  }
  // the company's skills, copied (or, once dropped from the file, removed) at each start; a missing or invalid file
  // changes none (one briefly absent mustn't remove them)
  if (r.company.ok) r.skills = r.syncCompanySkills(r.company.company.skills);
  // the Skills list's switches (parts/agents) write the user's choices, then run the company's pass again at once: the
  // company file read afresh; a missing or invalid one changes nothing. Returns the pass's result, null when none ran
  context.subscriptions.push(vscode.commands.registerCommand('agenticWorks.syncCompanySkills', () => {
    const now = readCompany(companyFile());
    return now.ok ? r.syncCompanySkills(now.company.skills) : null;
  }));
  // Agentic Works: Publish Company File (note 822): the company file in use and the person's changes, as one file
  context.subscriptions.push(vscode.commands.registerCommand('agenticWorks.publishCompany', () =>
    publishCompany({ vscode, context, findSecrets: require('../parts/agents/src/secretCheck').findSecrets })
      .catch((err) => { r.log(`Publish failed: ${errorText(err)}`); vscode.window.showErrorMessage(`Publish failed: ${(err && err.message) || err}`); })));
  // the sidebar's switch for the company's skill catalog: written to the choices, then applied here at once
  context.subscriptions.push(vscode.commands.registerCommand('agenticWorks.applySkillCatalog', () => r.applySkillCatalog()));
  // its skills, for the Skills tab's tree: fetched here, where the token is
  context.subscriptions.push(vscode.commands.registerCommand('agenticWorks.skillCatalogList', () => r.skillCatalogList()));
  // its tools, for a Codex tab (note 823)
  context.subscriptions.push(vscode.commands.registerCommand('agenticWorks.refreshCodexList', () => r.refreshCodexList()));
  // turned off while Agentic Works wasn't running: taken out of Claude Code now. On, a start checks nothing (a check is
  // a request to the company's server); Connect your tools registers it at its next check
  if (r.company.ok) {
    const cat = r.company.company.mcpServers.find((x) => x.skillCatalog);
    if (cat && !skillChoices.catalogOn(cat.id, skillChoices.readCatalogs())) {
      r.applySkillCatalog().catch((err) => r.log(`The skill catalog could not be turned off: ${errorText(err)}`));
    }
  }
  const companyKeys = r.setCompanyContexts();
  // the side bar's view at a start (docs/notes/101, 2026-12-15): the parts' side bar views say when they show or hide,
  // through a service offered before they start; once the first start is done, the last one is opened again if VS Code
  // opened the Explorer instead. The side bar dragged closed (2026-12-20): their pages say when they are at the side
  // bar's minimum width, and a view hiding then is opened again with agenticWorks.sideBar.keep on
  r.sideBar = new SideBarMemory({
    state: context.workspaceState || memoryState(),
    run: (id) => vscode.commands.executeCommand(id),
    isOn: (container) => { const id = SIDE_BAR_PARTS[container]; return r.parts.has(id) && r.state(id) === 'on'; },
    editorActive,
    keep: () => { try { return vscode.workspace.getConfiguration('agenticWorks').get('sideBar.keep') === true; } catch (_) { return false; } },
    log: (l) => r.log(l),
  });
  context.subscriptions.push(r.services.offer('agenticWorks', 'sideBarViews', { shown: (viewId, visible) => r.sideBar.shown(viewId, visible), narrowed: (viewId, narrow) => r.sideBar.narrowed(viewId, narrow) }));
  r.offerSignIns();
  // synchronous, before any part starts: VS Code restores tabs while they start (docs/notes/131-folders-under-one-name.md)
  try {
    r.carryOver({ home: os.homedir(), log: (l) => r.log(l) });
  } catch (err) {
    r.log(`The carry-over failed: ${err && err.message}`);
  }
  // not awaited: Agentic Works is active at once, whatever its parts do; `ready` is for tests
  const started = r.startAll();
  r.askSignIns('begin');   // side by side with them, and not awaited either
  // made once startAll has begun: the watch on the parts' context keys (r.contexts) is in place from its first line
  r.getStarted = new GetStarted({ agenticWorks: r, vscode, store: context.globalState, log: (l) => r.log(l),
    gitAddress: (address, orgs) => r.gitAddress(address, orgs) });
  r.ready = Promise.all([companyKeys, started, r.companyApplied]).then(() => undefined).catch((err) => r.log(`Agentic Works could not start its parts: ${errorText(err)}`));
  // the company's activity bar, from VS Code's next start: after the settings (ready waits on them) and never holding
  // up ready, the first start's pages or the parts; not awaited, and `activityBarApplied` is for tests
  r.activityBarApplied = r.ready.then(() => r.applyActivityBar()).catch((err) => r.log(`Activity bar: ${errorText(err)}`));
  // after the parts have started, and not awaited here: activation does not wait for it
  r.firstStarted = r.ready.then(() => r.firstStart()).catch((err) => r.log(`Agentic Works first start failed: ${errorText(err)}`));
  // its pages open, the note of its installation goes (src/installNote.js); not awaited
  r.firstStarted.then(() => closeInstallNote({ vscode, home: os.homedir(), log: (l) => r.log(l) }));
  // then the side bar's last view; the first start's own opening of the Perch view wins. Not awaited; for tests
  r.sideBarRestored = r.firstStarted.then(() => r.sideBar.restore({ skip: !!r.openedPerch }))
    .catch((err) => r.log(`Agentic Works could not reopen the side bar's view: ${errorText(err)}`));
  // git set from an address saved before (src/getStarted.js), once; not awaited either, and `gitApplied` is for tests
  r.gitApplied = r.ready.then(() => r.getStarted.applySavedGitAddress()).catch((err) => r.log(`Agentic Works could not set git from the saved address: ${errorText(err)}`));
  // Connect your tools' entries moved to the form due now, once the parts have started; not awaited either, and
  // `toolsMoved` is for tests
  r.toolsMoved = r.ready.then(() => r.moveToolEntries()).catch((err) => r.log(`Connect your tools could not move its entries: ${errorText(err)}`));
  // the old folders deleted once nothing older is installed or running (docs/notes/131-folders-under-one-name.md), after
  // the parts have started and after the steps above have begun; not awaited either, and `cleanedUp` is for tests
  r.cleanedUp = r.ready.then(() => r.cleanUp({ home: os.homedir(), env: process.env, log: (l) => r.log(l) }))
    .catch((err) => r.log(`The clean-up failed: ${err && err.message}`));
  return r;
}

// The company's location at this start (note 822), for the Connections page: { state, version, reason, required }.
// state is syncCompany's ('none', 'current', 'updated', 'unreachable') or 'pending' when it had not answered within
// its wait (it then goes on behind: a newer file it takes is read by the parts as they next look, all of it from the
// next start); version is the company file's in use at this start;
// required is agenticWorks.companyVersion as set.
function companySyncState(r, options = {}) {
  const sync = options.companySync || { state: 'none' };
  const required = String(vscode.workspace.getConfiguration('agenticWorks').get('companyVersion', '') || '').trim();
  const state = { state: sync.state, version: r.company.ok ? r.company.company.version : null, reason: sync.reason || '', required };
  // a reason may hold the location: a web address goes to the output channel without its query and fragment
  if (sync.state === 'updated') r.log(`The company file: version ${sync.version} taken from its location`);
  else if (sync.state === 'unreachable') r.log(`The company file's location was passed over: ${plainUrls(sync.reason)}`);
  else if (sync.state === 'pending') r.log(`The company file's location: ${plainUrls(sync.reason)}`);
  if (sync.state === 'pending' && options.companySyncDone) {
    options.companySyncDone.then((late) => {
      if (late.state === 'updated') r.log(`The company file: version ${late.version} taken from its location after this start`);
      else if (late.state === 'unreachable') r.log(`The company file's location was passed over: ${plainUrls(late.reason)}`);
      const version = Number.isInteger(late.version) ? late.version : r.companySync.version;   // the copy now in use
      r.companySync = { ...r.companySync, state: late.state, version,
        reason: late.state === 'updated' ? `version ${late.version} was taken after this start: parts read it as they next look, all of it from the next start` : late.reason || '' };
      if (r.connections) r.connections.send();   // the Connections page, when it is open, shows the row's new state
    }).catch((err) => r.log(`The company file's location: ${plainUrls(errorText(err))}`));
  }
  return state;
}

// VS Code gives what activate returns to any extension that asks (vscode.extensions.getExtension(…).exports), so it
// returns nothing: Agentic Works' object holds the context, with the secret storage where the Teams part keeps a
// sign-in code's tokens (docs/notes/101, 2026-12-06). In a folder VS Code doesn't trust nothing starts until it does:
// Agentic Works only says so (src/off.js), and reads the company file in the home for its title, nothing in the folder.
// Nor does anything start in a window that is to go over to its workspace file, or to close beside that one's window (note
// 151): VS Code then waits for what this returns, and so does a tab that it gives back.
function activate(context, options) {
  closed = false;
  const output = outputChannel(context);
  const opts = { ...options, output }, log = (l) => output.appendLine(l);
  const { company } = readCompany(companyFile());   // none when there is no file, or one that can't be used
  oneWindow = createOneWindow({ vscode, context, company, log, ...opts.oneWindow });
  const joining = createJoinRecord(context, log);   // the folders that Repos was adding to the window
  if (vscode.workspace.isTrusted) {
    joining.clear();   // none that VS Code doesn't trust
    const going = oneWindow.over();
    return going ? going.then(() => (closed ? undefined : begin(context, opts))) : begin(context, opts);
  }
  off = offUntilTrusted({ vscode, state: context.workspaceState || memoryState(), name: (company && company.title) || 'Agentic Works',
    editorActive, only: markdownCommands(), joining: joining.list().length ? createJoining({ vscode, context, log }) : null,
    types: () => readParts(context.extensionPath).flatMap((p) => p.webviews), begin: () => begin(context, opts), log, timers: opts.timers });
  return undefined;
}

// The window's start. With agenticWorks.companySource set, the company's file is read from its location first, waited on
// for at most 3 s (src/companySource.js, note 822): it then returns a promise of nothing, and the start goes on with the
// copy there is whatever happens.
function begin(context, opts) {
  // the notice's keys, set until now in a folder that has just been trusted, and left over in one that was trusted while
  // its window's extensions were stopped
  showNotice(vscode, false).catch((err) => opts.output.appendLine(`Agentic Works could not take back that it is off: ${errorText(err)}`));
  let source = '';
  try {
    source = String(vscode.workspace.getConfiguration('agenticWorks').get('companySource', '') || '').trim();
  } catch (_) { /* no setting: no location */ }
  if (!source) {
    start(context, opts);
    return undefined;
  }
  return syncAtStart({ source, home: os.homedir(), ...(opts.fetch ? { fetch: opts.fetch } : {}), ...(opts.companyWait !== undefined ? { wait: opts.companyWait } : {}) })
    .catch((err) => ({ result: { state: 'unreachable', reason: errorText(err) }, done: null }))
    .then(({ result, done }) => {
      if (closed) return;   // the window closed while the location was read: nothing to start
      start(context, { ...opts, companySync: result, companySyncDone: done });
    });
}

async function deactivate() {
  closed = true;
  if (oneWindow) oneWindow.close();
  oneWindow = null;
  if (off) off.dispose();
  off = null;
  if (!agenticWorks) return;
  const r = agenticWorks;
  agenticWorks = null;
  if (r.sideBar) r.sideBar.dispose();   // first: the parts' views hiding as the window closes record nothing
  await r.stopAll();
}

module.exports = { activate, start, deactivate, AgenticWorks, getStartedRequestFile };
