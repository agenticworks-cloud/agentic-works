'use strict';
// Claude Code session via the Agent SDK. No VS Code dependency: the host passes
// callbacks. Streaming-input mode keeps one CLI process per session so every
// turn shares the same prompt cache and context.

const { randomUUID } = require('crypto');
const os = require('os');
const path = require('path');
const { Relay } = require('./relay');
const { gatewaySettings, offGatewaySettings, signInSettings, apiKeySettings, ownBackendSettings } = require('./gateway');
const { privateSettings } = require('./settingsFile');
const { probeBaseUrls } = require('./gatewayCheck');
const { EDIT_TOOLS } = require('./permissions');
const { askFor, checkOutput, outputStrings, allowMarks, foundValues, canHide, holdsAnyOf, outsideSource, mcpAnswer, named, ASK_MATCHER, MAX_CHECK_CHARS, text: secretText } = require('./toolSecrets');
const { answerParts, hideHere, foundOf, answerWhere, itemOf } = require('./mcpOutput');
const { markOutside, outsideOf } = require('./secretHook');
const { claudeFiles } = require('./sessionStore');
const { trim, keptOf, told, MB } = require('./trimTranscripts');
const { limitSaid, refusalOf } = require('./limitRefusal');
const { grantedPermissions } = require('./sessionGrants');
const { askRules, ruleThatMayCatch } = require('./askRules');
// the look for held values (note 721), in the windows' sockets. A module that fails to load, or has no look, leaves the
// check to its rules; each tab says so, and why (secretHooks), as nothing else would show it
let lookForHeld = null, lookMissing = '';
try {
  ({ lookForHeld } = require('./secretWindows'));
  if (typeof lookForHeld !== 'function') { lookForHeld = null; lookMissing = 'secretWindows.js has no lookForHeld'; }
} catch (e) { lookMissing = String((e && e.message) || e).split('\n')[0]; }

/**
 * What is pushed, given out one by one. With a `gate`, which is awaited before each, an item stays in `items` till the
 * gate has opened for it, so that it can still be taken back, and nothing is given out once the queue is closed.
 */
class AsyncQueue {
  constructor({ gate } = {}) { this.items = []; this.waiters = []; this.closed = false; this.gate = gate; }
  /** What still waits for the gate. */
  get held() { return this.gate ? this.items : []; }
  push(item) { if (this.closed) return; this.items.push(item); this._wake(); }
  close() { this.closed = true; this._wake(); }
  _wake() { for (const wake of this.waiters.splice(0)) wake(); }
  async _next() {
    for (;;) {
      while (!this.items.length && !this.closed) await new Promise((wake) => this.waiters.push(wake));
      if (this.gate && !this.closed) await this.gate();
      if (this.closed && (this.gate || !this.items.length)) return { value: undefined, done: true };
      if (this.items.length) return { value: this.items.shift(), done: false };
    }
  }
  [Symbol.asyncIterator]() {
    return {
      next: () => this._next(),
      return: () => { this.close(); return Promise.resolve({ value: undefined, done: true }); },
    };
  }
}

/**
 * @param {object} opts
 * @param {string} opts.cwd
 * @param {(ev: object) => void} opts.emit            normalized events for the UI
 * @param {(req: object) => Promise<object>} opts.askPermission  resolves to {decision:'allow'|'always'|'deny', message?}
 * @param {string} [opts.permissionMode]
 * @param {string} [opts.model]
 * @param {string} [opts.effort]                      low | medium | high | xhigh | max; empty uses the model default
 * @param {string} [opts.resume]                      session id to resume
 * @param {boolean} [opts.fork]                       resume a copy of it instead, under an id of its own (forkSession)
 * @param {string} [opts.executable]                  path to claude CLI
 * @param {number} [opts.costBefore]                   the session's cost so far, as last reported, so the first turn's own cost is known
 * @param {Record<string,string>} [opts.env]           variables added to the process's environment: a gateway's ANTHROPIC_BASE_URL and token,
 *   an API key, and the blanks ('') of what the profile's way clears (profileLaunch.claudeLaunchOf). They are in its settings too
 *   (backendSettings), but for CLAUDE_CONFIG_DIR
 * @param {string[]} [opts.unset]                     variables the process runs without, though this one has them: a sign-in's
 *   (profileLaunch.SIGN_IN_REMOVES)
 * @param {string} [opts.topicRule]                   the tab's topic rule file, named to the process as AGENTIC_WORKS_TOPIC_RULE
 * @param {{target: string, candidates?: string[], key?: string}} [opts.gateway]  run the process through a relay to this base URL, so each
 *   response's model is seen (events of kind `relay`); with candidates (a company's addresses), to the first of them that
 *   answers as the process starts, said in an event of kind `gatewayResolved`, else to `target` (resolveGatewayTarget)
 * @param {{bedrock: boolean, names?: Record<string,string>, aws?: {region?: string, profile?: string}}} [opts.backend]  a backend of this
 *   tab's own (API / Bedrock, or the subscription or an Anthropic API key), as the process's settings, whatever the window's file says; on
 *   Bedrock, the models that file names for it (gateway.bedrockNames), and the region and profile
 * @param {boolean} [opts.apiKey]                     an Anthropic API key's process (its key in `env`): its settings clear whatever
 *   would send the key elsewhere, or another credential in its place (gateway.apiKeySettings)
 * @param {boolean} [opts.signIn]                     a sign-in's process: its settings let nothing outrank its login (gateway.signInSettings)
 * @param {{enabledPlugins: object, permissions?: object, hooks?: object}} [opts.pluginSettings]  the tab's skill pack (note 251): its plugins on, the others off, and for tstack its deny and its hooks, merged into the settings above (mergeSettings)
 * @param {{hooks: object}} [opts.companySettings]  the company's own hooks from company.json (note 820, companyHooks.js), merged after the skill pack's
 * @param {{command: string, args: string[], env?: object}} [opts.search]  the codebase search MCP server (src/codeIndex.js)
 * @param {(tool: string, input: object, o: {blockedPath?: string, claudeDir?: string}) => ({from: string, rows: string[]} | null)} [opts.autoAllow]
 *   the tab's permission switches: a non-null answer allows the tool without a card (an event of kind `allowed` says so); null, or a
 *   throw, asks as usual. Given the path Claude Code says the call is held up on, when it says one, and where the tab's environment
 *   puts Claude Code's own folder (CLAUDE_CONFIG_DIR, as set: unset, empty or relative included). Never asked of a question, nor of an
 *   ask Claude Code routes to a person (personOnly), nor while Claude Code says it is in plan. Its answer to a command that an ask rule
 *   of the user's may catch a part of is not taken (askRules.js).
 * @param {{config: () => import('./toolSecrets').CheckConfig, dir?: string, hide?: (texts: string[], o: object) => object|null,
 *   exceptions?: () => {ignore: string[], allowed: string[]}}} [opts.toolCheck]  the secret check on tools (note 720), as
 *   this tab's own hooks (secretHooks), with the settings `config()` gives on each call: events of kind `secretFound` say what it found,
 *   by rule, never a value. `dir`, the program's folder, keeps the session's mark (Sends); with none, nothing is marked. `hide`, the
 *   window's hide of an MCP answer's texts (`{ fields, where: { item }, hits }`), which holds what it hid under this tab and replies
 *   `{ texts, notice, held }`, or a promise of that; null, or none, when it can't (note 723). `exceptions`, the user's Not a secret
 *   and ignore, by which the tab hides an MCP answer itself; with none, the config's own
 * @param {boolean} [opts.fast]                       fast mode from the start: `fastMode` in this process's own settings (never a
 *   headless run's), without which Claude Code refuses it to a session of the Agent SDK; setFast changes it since
 * @param {boolean} [opts.noLimitWait]                Claude Code's own wait for a usage limit's end is off, in this
 *   process's own settings too. A tab's process doesn't wait today; if an update makes it, it and the tab would both go
 *   on (note 232)
 * @param {{rules: string[], folders: string[]}} [opts.grants]  what an Always allowed in the tab's process before this
 *   one (sessionGrants.js, note 232), given to this one as it starts (_grant)
 * @param {boolean} [opts.mayBypass]                  it may be put in Bypass later, whatever mode it starts in
 * @param {{config: () => {enabled: boolean, days: number, megabytes: number}}} [opts.trim]  a big old session's transcript is
 *   trimmed before the process starts on it (note 280, trimFirst), by the settings `config()` gives then
 * @param {{start: () => Promise<import('./repoHost').Given>, look: () => Promise<{stamp: string, servers?: object}>,
 *   hasServers?: () => boolean}} [opts.repos]  the user's repos (note 253): `start` gives what the process is started
 *   with of them, our folders with copies of their skills, their sub-agents and the settings that go with these;
 *   `look`, before each message, gives another `stamp` than the last one where the copies are others, and as `servers`
 *   their MCP servers ({ name: McpServerConfig }, the same JSON while nothing changed; none when not said), which the
 *   process is only ever given this way (_look); `hasServers` says at once, without asking the disk, whether this chat
 *   could get one
 * @param {number} [opts.lookMs]                      how long a message waits for that look at most, 2000 when not said
 * @param {{tool: string, line: (texts: string[]) => string}} [opts.skillSearch]  the company's search for skills (note
 *   253): its tool as Claude Code calls it, and what Claude is told beside an answer of it that has these texts, '' for
 *   nothing (searchHooks)
 * @param {(line: string) => void} [opts.trace]       a line for the output, with no words of the conversation
 * @param {object} [opts.sdk]                         stands in for the Agent SDK (the tests', which start no claude)
 */
class ClaudeAgent {
  constructor(opts) {
    this.opts = opts;
    this.emit = opts.emit;
    this.queue = new AsyncQueue({ gate: opts.repos && (() => this._look()) });
    this.folders = [];               // our folders with the repos' skills that the process was given (opts.repos)
    this.skillsRead = null;          // the stamp of what Claude Code has read of them; null while nobody knows (_look)
    this.serversRead = '{}';         // the JSON of the repos' MCP servers that the process has; null while nobody knows
    this.serverAsks = 0;             // how many times it was given others
    this.query = null;
    this.alive = false;              // the process is up, between turns too (running is a turn in progress)
    this.ended = false;              // the run is over (the process ended, or never started): it reads no more messages
    this.sessionId = opts.fork ? null : opts.resume || null;   // a copy's id is its own, said (session) when it comes
    this.running = false;
    this.pending = 0;                // messages sent and not yet answered
    this.waiting = [];               // the queued messages Claude Code has not yet taken up, by bubble id, oldest first
    this.sentAs = new Map();         // the id that each queued message went under last, by bubble id (send)
    this.limitLast = null;           // what Claude Code last said of a usage limit in the turn under way (limitSaid)
    this.lastAnswer = '';
    this.lastCost = typeof opts.costBefore === 'number' ? opts.costBefore : null;   // Claude Code reports the session's whole cost; a turn's is the difference
    this.live = '';          // streamed text for the in-flight assistant message
    this.pendingAsks = new Set();    // the secret check (secretHooks): the calls it asked about, until the user answers the card
    this.asked = new Set();          // those the user said yes to: their output passes
    this.replaced = new Map();       // the outputs it replaced, by call: the values found, and a test for them, until Claude Code passes the result on
    this.fastFlag = !!opts.fast;     // fast mode as this process was last asked for it: at its start, or since (setFast)
    this.fastAsks = 0;               // its changes asked of Claude Code and not answered yet: what it says meanwhile is of the state before them (fastSaid)
    // what of Claude Code's word is not of the last change asked (fastSaid): 'turn', all that the turn under way when
    // it was asked says, its result the last of it; 'result', asked with no turn under way, a result that comes before
    // any turn has started; '' when nothing is
    this.fastStale = '';
    this.noBypass = false;           // its process was not started for Bypass, which it can't be put in then (setPermissionMode)
    this.dropSettings = () => {};    // removes the file its settings are in, when they are in one (settingsFile)
    this.abort = new AbortController();
    this.done = this._run();         // settled once its process is gone, when another may go on with its session
  }

  async _run() {
    let sdk;
    try { sdk = this.opts.sdk || await import('@anthropic-ai/claude-agent-sdk'); }
    catch (err) { this.ended = true; this.emit({ kind: 'error', text: 'Claude Agent SDK not installed: ' + err.message + '. Run `make deps` in /git/perch.' }); return; }

    // Claude Code's word on whether a turn is running (session_state_changed, read by _state) is only sent to a host
    // that asks for it. Without the flag the SDK has the CLI send it marked host-only, and swallows it.
    const env = Object.assign(processEnv(this.opts), { CLAUDE_CODE_EMIT_SESSION_STATE_EVENTS: '1' });
    // the secret check runs here, as the tab's own hooks: the program the user's settings run on each tool call steps aside
    // for a Claude Code whose parent is this process (secretHook.js)
    // the window this tab belongs to: the aw-mcp-filter its agent runs asks it first (note 722). Set whether the check is
    // on or not, as the filter runs either way
    env.AW_SECRET_WINDOW = String(process.pid);
    if (this.opts.toolCheck) env.PERCH_SECRET_CHECK_HOST = String(process.pid);
    const starting = this.opts.repos && startRepos(this);   // beside the trim: neither waits for the other
    const older = this.opts.trim ? await trimFirst(this, env) : {};
    const { folders, agents, settings: forRepos, stamp } = starting ? await starting : NO_REPOS;
    if (this.abort.signal.aborted) { this.emit({ kind: 'busy', busy: false }); return; }   // the tab closed meanwhile
    if (this.opts.gateway) {
      // through the relay, which forwards to the gateway and reads which model each response came from
      // a company's gateway can have more than one address (one on the VPN, one off it): the first that answers now
      const target = await resolveGatewayTarget(this.opts.gateway, { onProbed: (baseUrl) => this.emit({ kind: 'gatewayResolved', baseUrl }) });
      if (this.abort.signal.aborted) { this.emit({ kind: 'busy', busy: false }); return; }   // the tab closed while the addresses were asked
      try { this.relay = new Relay({ target, onCall: (c) => this.emit(Object.assign({ kind: 'relay' }, c)), onRefused: (r) => this.emit(Object.assign({ kind: 'gatewayRefused' }, r)) }); await this.relay.start(); env.ANTHROPIC_BASE_URL = this.relay.url(); }
      catch (err) { this.ended = true; this.emit({ kind: 'error', text: 'the gateway relay could not start: ' + String(err && err.message || err) }); this.emit({ kind: 'busy', busy: false }); return; }
    }
    // for this tab's process alone (a headless run beside it is given launchSettings, never these): fast mode, which
    // Claude Code refuses to a session of the Agent SDK unless the flag settings ask for it, and no wait of its own at
    // a usage limit
    const launch = launchSettings(this.opts, env.ANTHROPIC_BASE_URL);
    const own = { ...(this.fastFlag ? { fastMode: true } : {}), ...(this.opts.noLimitWait ? { autoContinueAtUsageLimit: false } : {}) };
    const settings = mergeSettings(Object.keys(own).length ? Object.assign({}, launch, own) : launch, forRepos);
    const options = {
      cwd: this.opts.cwd,
      permissionMode: this.opts.permissionMode || 'default',
      includePartialMessages: true,
      abortController: this.abort,
      env,
      stderr: (d) => this.emit({ kind: 'stderr', text: String(d) }),
      canUseTool: (toolName, input, o) => this._ask(toolName, input, o || {}),
    };
    // codebase search (codeindex/server.py, docs/notes/240): a tool the agent calls, never retrieval into the prompt.
    // Always loaded, so it is in the first request's tool list and stays there: the prefix the cache keeps does not move.
    if (this.opts.search) {
      options.mcpServers = { codebase: Object.assign({ type: 'stdio' }, this.opts.search, { alwaysLoad: true }) };
      options.allowedTools = ['mcp__codebase__codebase_search', 'mcp__codebase__codebase_status'];   // read-only: no permission card per search
    }
    // of the user's repos: our folders with copies of their skills and commands, which it reads as it starts, never a
    // repo itself; and their sub-agents
    if (folders.length) options.additionalDirectories = folders;
    if (Object.keys(agents).length) options.agents = agents;
    this.folders = folders; this.skillsRead = stamp;
    const { hooks } = [this.opts.toolCheck && secretHooks(this), this.opts.skillSearch && searchHooks(this.opts), older]
      .reduce((all, more) => mergeSettings(all, more && { hooks: more }), { hooks: {} });
    if (Object.keys(hooks).length) options.hooks = hooks;
    if (this.opts.model) options.model = this.opts.model;
    if (this.opts.effort) options.effort = this.opts.effort;
    // a copy of the session, under an id of its own, where the original can't be continued (isOwnerRefusal); the original
    // stays as it was
    if (this.opts.resume) { options.resume = this.opts.resume; if (this.opts.fork) options.forkSession = true; }
    if (this.opts.executable) options.pathToClaudeCodeExecutable = this.opts.executable;
    if (options.permissionMode === 'bypassPermissions' || this.opts.mayBypass) options.allowDangerouslySkipPermissions = true;
    else this.noBypass = true;

    // settings with a key in them are a file, there as long as the process is (settingsFile); if it can't be written,
    // nothing starts: neither with the key in its arguments nor without it
    try { const given = privateSettings(settings); this.dropSettings = given.drop; if (given.settings) options.settings = given.settings; }
    catch (err) { this.dispose(); this.ended = true; this.emit({ kind: 'error', text: 'Claude Code could not start: ' + err.message }); this.emit({ kind: 'busy', busy: false }); return; }
    this.emit({ kind: 'status', text: 'ready' });
    try {
      this.query = sdk.query({ prompt: this.queue, options });
      try { this.opts.spawned?.(); } catch (_) { /* ownGroup.js: the tab goes on without */ }
      this.alive = true;
      this._grant(settings);   // before anything else is asked of it, so that it holds from the first tool call
      this._commands(); this._context();
      for await (const m of this.query) this._onMessage(m);
      this.emit({ kind: 'status', text: 'session ended' });
    } catch (err) {
      if (!this.abort.signal.aborted) this.emit({ kind: 'error', text: String(err && err.message || err) });
    } finally {
      this.alive = false; this.ended = true; this.running = false; this.pending = 0; this._settle();
      compacting(this, false);   // nor does it compact any more
      this.replaced.clear();   // no result can come now: the values found are dropped
      if (this.relay) { this.relay.stop(); this.relay = null; }
      this.dropSettings();
      this.emit({ kind: 'busy', busy: false });
    }
    await exited(this.query, this.opts.trace);
  }

  /**
   * What an Always allowed in the process before this one (opts.grants), given to this one while it runs, beside the
   * permissions of the `settings` it was launched with. Not waited for: the messages go on. Claude Code's own words on
   * a refusal can quote a rule, so they are not said. A process that has ended refuses too, and its own error says why.
   */
  async _grant(settings) {
    const permissions = grantedPermissions(this.opts.grants, settings);
    if (!permissions) return;
    try { await this.query.applyFlagSettings({ permissions }); }
    catch (_) {
      // that the process has ended is known a moment after its refusal
      setImmediate(() => { if (!this.ended) this.emit({ kind: 'error', text: 'what you allowed for this session could not be passed on: Claude Code asks again' }); });
    }
  }

  /**
   * The look before each message (the queue's gate, note 253): where the copies of the repos' skills are others than
   * those that Claude Code has read, it is asked to read them again, and where the repos' MCP servers are others than
   * those that its process has, it is given these. The message goes after both, `lookMs` later at the latest. Only an
   * answer tells what it has: once asked, it is asked before each message until it answers. In a chat that was given no
   * folder and no server, and could get none, nothing can change, and no message waits: there the look is only for the
   * lists in the sidebar.
   */
  async _look() {
    const { repos, lookMs = 2000, trace = () => {} } = this.opts;
    // where it can't say whether this chat could get a server, the look is waited for
    const couldGet = () => { try { return !!repos.hasServers?.(); } catch (_) { return true; } };
    const isWaited = this.folders.length > 0 || this.serversRead !== '{}' || couldGet();
    let hasGone = false, timer, isSkillsLate = true, isServersLate = false;
    const failed = (err) => { trace(`the look at the repos' skills failed: ${String((err && err.message) || err)}`); };
    const look = async () => {
      const { stamp, servers = {} } = await repos.look();
      if (hasGone || this.queue.closed) return;
      // neither waits for the other
      isServersLate = true;
      await Promise.all([this._readSkills(stamp).catch(failed).then(() => { isSkillsLate = false; }),
        this._setServers(servers).then(() => { isServersLate = false; })]);
    };
    const looked = look().catch(failed);
    if (isWaited) {
      const isLate = await Promise.race([looked, new Promise((resolve) => { timer = setTimeout(resolve, lookMs, true); })]);
      clearTimeout(timer);
      if (isLate && !this.queue.closed) {
        if (isSkillsLate) trace(`the look at the repos' skills took longer than ${lookMs / 1000} s: the message goes without it`);
        // not without them: Claude Code itself holds a message until the call is answered
        if (isServersLate) trace(`the repos' MCP servers weren't set within ${lookMs} ms: the message goes, and Claude Code holds it until they are`);
      }
    }
    hasGone = true;
  }

  async _readSkills(stamp) {
    // a chat that was given no folder of ours has none of the skills to read again
    if (!this.folders.length || stamp === this.skillsRead || typeof this.query.reloadSkills !== 'function') return;
    this.skillsRead = null;
    await this.query.reloadSkills();
    this.skillsRead = stamp;
  }

  /**
   * Gives the process the repos' MCP servers. Only so, and never as it starts: a server given at the start can't be
   * taken away again (tried with Claude Code 2.1.351). For the same reason `codebase`, given at the start, is never
   * named here: it stays without that. Never rejects. The output has the servers' names alone: an error's words may
   * quote a server's definition.
   */
  async _setServers(given) {
    const { codebase, ...servers } = given;
    const { trace = () => {} } = this.opts, json = JSON.stringify(servers);
    if (json === this.serversRead || typeof this.query.setMcpServers !== 'function') return;
    const asked = ++this.serverAsks;
    this.serversRead = null;
    try {
      const answer = await this.query.setMcpServers(servers);
      // one that comes after a newer call says nothing of what the process has
      if (asked === this.serverAsks) this.serversRead = json;
      const failed = Object.keys(answer?.errors ?? {});
      if (failed.length) trace(`the repos' MCP servers that didn't start: ${failed.join(', ')}`);
    } catch (_) {
      // nothing to say of a closed tab, or of a process that has ended, which is known a moment after its refusal
      setImmediate(() => { if (!this.queue.closed && !this.ended) trace(`the repos' MCP servers could not be set: ${Object.keys(servers).join(', ') || 'none'}`); });
    }
  }

  /**
   * Claude Code asks whether a tool may run (canUseTool), and the user's card decides. A question for the user is such a
   * call too: its answers go back as part of the tool's input.
   *
   * A "no" from the user (Deny, or Skip on a question) stops the session's work, as Stop does. The refusal by itself ends
   * only the turn that asked: sub-agents working in the background go on, Claude Code says running for as long as they do,
   * and the tab showed working long after the "no" (seen 2026-11-28). So Claude Code is asked to stop first, and given the
   * refusal once it has: what stops is the turn that asked and the background work, never the turn of a message queued
   * behind the card, which runs next. A card Claude Code has taken back (`signal`: its turn was stopped while the card was
   * open) is reported as `taken_back`, and the tab settles it with a refusal of its own; a "no" that reaches it first
   * stops nothing, since whatever runs by then is not what it asked about.
   *
   * The tab's switches answer first (note 710), but never a question, nor while Claude Code says it is in plan (whatever
   * the tab's own mode says), nor an ask Claude Code routes to a person. It may not say so of an ask rule of the
   * user's that caught a part of a command, so before a switch's yes to one the rules are looked for in it (askRules),
   * and the card names the one that may be about it.
   */
  async _ask(toolName, input, o) {
    const { suggestions, signal } = o;
    // why it asks, for the card to show, where it is a person's to judge (SAYS_WHY)
    let why = SAYS_WHY.has(o.decisionReasonType) && typeof o.decisionReason === 'string' ? o.decisionReason : '';
    if (toolName !== 'AskUserQuestion' && typeof this.opts.autoAllow === 'function' && this.reportedMode !== 'plan' && !personOnly(o, toolName, input)) {
      let by = null;
      const claudeDir = Object.assign({}, process.env, this.opts.env || {}).CLAUDE_CONFIG_DIR;   // as the tab's process has it (_run)
      try { by = this.opts.autoAllow(toolName, input, { blockedPath: o.blockedPath, claudeDir }); } catch (_) { /* a failing switch asks, as before */ }
      if (by && (toolName === 'Bash' || toolName === 'Monitor')) {
        const rules = await askRules(this.query), rule = rules && ruleThatMayCatch(rules, input.command);
        // its turn was stopped meanwhile, or its process let go: nobody waits for an answer, and a card would ask for one
        if (signal && signal.aborted) return { behavior: 'deny', message: 'The turn was stopped.' };
        if (rule) why = `The ask rule ${rule} may be about a part of this command, so the Permissions switches leave it to you.`;
        if (!rules) why = "Claude Code didn't say what its ask rules are, so the Permissions switches leave this command to you.";
        if (why) by = null;
      }
      if (by) { this.emit({ kind: 'allowed', tool: toolName, input, from: by.from }); return { behavior: 'allow', updatedInput: input }; }
    }
    const id = randomUUID();
    if (toolName === 'AskUserQuestion' && input && Array.isArray(input.questions)) this.emit({ kind: 'question', id, questions: input.questions });
    else this.emit(Object.assign({ kind: 'permission', id, tool: toolName, input, hasSuggestions: !!(suggestions && suggestions.length) }, why ? { reason: why } : {}));
    const wait = this.opts.askPermission({ id, tool: toolName, input });
    // Claude Code takes the card back when its turn is stopped while the card is open, and says so through `signal`. The
    // tab settles the card, and its own refusal ends this wait. Reported once the wait is the tab's, so it has the card.
    const takenBack = () => this.emit({ kind: 'taken_back', id });
    if (signal) { if (signal.aborted) takenBack(); else signal.addEventListener('abort', takenBack, { once: true }); }
    let answer;
    try { answer = await wait; } finally { if (signal) signal.removeEventListener('abort', takenBack); }
    const res = permissionResult(toolName, input, answer, suggestions);
    // a call the secret check asked about (secretHooks): the user's yes lets its output through; any other answer leaves it checked
    if (o.toolUseID && this.pendingAsks.delete(o.toolUseID) && res.behavior === 'allow') this.asked.add(o.toolUseID);
    // an Always: what it allowed is this process's alone, so the tab is told, for the next one (note 232)
    if (res.updatedPermissions && res.updatedPermissions.length) this.emit({ kind: 'granted', updates: res.updatedPermissions });
    if (res.interrupt && !(signal && signal.aborted)) await this._stop();
    return res;
  }

  /**
   * Asks Claude Code to stop the turn and the background work, whether or not a turn is running (a sub-agent's card can
   * be open after the turn that started it has ended). Waits for its answer, but not past `wait` ms: one that cannot be
   * asked, refuses or never answers must not hold a refusal back.
   */
  async _stop(wait = 2000) {
    const q = this.query;
    if (!q || typeof q.interrupt !== 'function') return;
    let timer;
    const asked = (async () => q.interrupt())().catch(() => { /* older CLI */ });
    await Promise.race([asked, new Promise((r) => { timer = setTimeout(r, wait); })]);
    clearTimeout(timer);
  }

  /**
   * Claude Code's own word on whether a turn is running. It is authoritative: the count of results below is not, because
   * two messages sent during a turn can be taken up together and answered with one result, which would leave a tab
   * shown as working for good.
   */
  _state(state) {
    this.stated = (this.stated || 0) + 1;    // how many times the CLI has said; the live test checks the signal arrives at all
    this.said = state;                        // its latest word: while it says running, a result does not end the work
    if (state === 'idle') {
      // a message that waits for the look before it isn't with Claude Code yet: the tab goes on with that one
      const held = this.queue ? this.queue.held : [];
      this._settle(held);
      if (held.length) this.pending = held.length;
      else if (this.running || this.pending) { this.running = false; this.pending = 0; this.emit({ kind: 'busy', busy: false }); }
    }
    else if (state === 'running' && !this.running) { this.running = true; this.pending = Math.max(1, this.pending); this.emit({ kind: 'busy', busy: true }); }
    if (state === 'running' && this.stopAsked) { this.stopAsked = false; this.interrupt(); }
  }

  /** How full the context window is. Asked after every turn; a failure just leaves the last figure in place. */
  async _context() {
    if (!this.query || typeof this.query.getContextUsage !== 'function') return;
    try { const u = await this.query.getContextUsage(); if (u && typeof u.percentage === 'number') this.emit({ kind: 'context', percent: u.percentage, used: u.totalTokens, max: u.maxTokens, model: u.model }); } catch (_) { /* older CLI */ }
  }
  async _commands() {
    if (!this.query || typeof this.query.supportedCommands !== 'function') return;
    try { this.emit({ kind: 'commands', list: await this.query.supportedCommands() }); } catch (_) { /* older CLI */ }
  }

  /**
   * Claude Code says which queued messages a turn has taken up: the client uuids it was given, on the turn's first stream
   * event and first assistant message (`user_message_uuids`, and `user_message_uuid` for the last of them). Each is no longer
   * queued from then: it can no longer be removed, and its bubble is an ordinary one.
   */
  _taken(m) {
    if (!this.waiting.length || !m) return;
    const ids = new Set([].concat(Array.isArray(m.user_message_uuids) ? m.user_message_uuids : [], typeof m.user_message_uuid === 'string' ? [m.user_message_uuid] : []));
    if (!ids.size) return;
    this.waiting = this.waiting.filter((q) => { if (!ids.has(this.sentAs.get(q))) return true; this.emit({ kind: 'dequeued', qid: q }); return false; });
  }
  /**
   * The tasks that run on in the background, between turns too (a command started in the background, a backgrounded agent),
   * as Claude Code lists them each time the set changes: the whole set, replacing the last. Housekeeping it marks `ambient`
   * is left out, as it asks. Each keeps the time it was first seen, so the page can say for how long it has run.
   */
  _tasks(list) {
    const seen = this.taskSince || new Map(), now = Date.now(), next = new Map();
    const tasks = (Array.isArray(list) ? list : []).filter((t) => t && t.task_id && !t.ambient).map((t) => {
      const since = seen.get(t.task_id) || now; next.set(t.task_id, since);
      return { id: String(t.task_id), type: String(t.task_type || ''), description: String(t.description || ''), since };
    });
    this.taskSince = next;
    this.emit({ kind: 'background', tasks });
  }

  /**
   * Nothing is queued any more (the session is idle, or its process ended): any bubble still marked queued is not, but
   * for those of messages `held` in the tab's own queue.
   */
  _settle(held = []) {
    for (const q of this.waiting.splice(0)) {
      if (held.some((m) => m.uuid === this.sentAs.get(q))) this.waiting.push(q); else this.emit({ kind: 'dequeued', qid: q });
    }
  }

  /**
   * A response of the main conversation, by the model that gave it, as the API named it (`message.model`): the turn's
   * result lists them, so a turn answered by another model than the one chosen can say so. A response comes as one frame
   * per block, all with its id. A frame can replace frames a refusal fallback took back (`supersedes`); Claude Code's own
   * messages ('<synthetic>') are no model's.
   */
  _answered(m) {
    for (const u of Array.isArray(m.supersedes) ? m.supersedes : []) this._retract(u);
    const msg = m.message || {}, model = typeof msg.model === 'string' ? msg.model : '';
    const key = msg.id || m.uuid;
    if (!model || model.startsWith('<') || !key) return;
    (this.answers = this.answers || new Map()).set(key, model);
    if (m.uuid) (this.frames = this.frames || new Map()).set(m.uuid, key);
  }
  /** A frame Claude Code took back: the response it belonged to answered nothing. */
  _retract(uuid) { const key = this.frames && this.frames.get(uuid); if (key !== undefined && this.answers) this.answers.delete(key); }

  /**
   * The model's safeguards refused a response, and Claude Code retried it on a fallback model: for the rest of the session
   * (scope 'session', or none from an older CLI), or for that one response of a sub-agent or side question ('local'). The
   * frames of the refused response, which it lists, answered nothing.
   */
  _fellBack(m) {
    for (const u of Array.isArray(m.retracted_message_uuids) ? m.retracted_message_uuids : []) this._retract(u);
    this.emit({ kind: 'fallback', from: String(m.original_model || ''), to: String(m.fallback_model || ''), scope: m.scope === 'local' ? 'local' : 'session',
      category: typeof m.api_refusal_category === 'string' ? m.api_refusal_category : '', text: String(m.content || '') });
  }

  _onMessage(m) {
    if (m.session_id && !this.sessionId) { this.sessionId = m.session_id; this.emit({ kind: 'session', id: m.session_id }); carryMark(this); }
    // /clear, or a plan approved with its context cleared: another conversation in the same process, which its init names
    // (a conversation_reset's ids don't). Unsaid, the next process would resume the one that was cleared (note 232).
    // Its cost starts at 0
    else if (m.type === 'system' && m.subtype === 'init' && m.session_id && m.session_id !== this.sessionId) { this.sessionId = m.session_id; this.lastCost = 0; this.emit({ kind: 'session', id: m.session_id }); }
    this._taken(m);
    switch (m.type) {
      case 'system':
        // the mode Claude Code is in, said at its start and at each change: it can enter plan by itself (EnterPlanMode), and
        // in plan no switch answers (_ask)
        if ((m.subtype === 'init' || m.subtype === 'status') && typeof m.permissionMode === 'string') {
          this.reportedMode = m.permissionMode;
          // the tab hears each: where the process goes by itself, the next account's goes on from (note 232)
          this.emit({ kind: 'mode', mode: m.permissionMode, changed: m.subtype === 'status' });
        }
        // compacting the conversation (Sean, 2026-12-11): Claude Code says "compacting" as it starts, again every 30
        // seconds, and as it ends a status that names no mode, "failed" and why when it failed; one naming the mode it
        // changed to says nothing of it. A failure is said with Claude Code's reason, unless the user stopped it
        if (m.subtype === 'status' && (m.status === 'compacting' || typeof m.permissionMode !== 'string')) compacting(this, m.status === 'compacting');
        if (m.subtype === 'status' && m.compact_result === 'failed' && !/abort|cancel/i.test(String(m.compact_error || ''))) this.emit({ kind: 'status', text: 'context not compacted' + (m.compact_error ? ': ' + m.compact_error : '') });
        // the model actually in use, for the tab's tooltip; Claude Code's version, for whether it can take an output the
        // secret check replaces (secretHooks)
        if (m.subtype === 'init') { if (m.model) this.emit({ kind: 'model', id: m.model }); if (typeof m.claude_code_version === 'string') this.ccVersion = m.claude_code_version; fastSaid(this, m); }
        else if (m.subtype === 'compact_boundary') { compacting(this, false); this.emit({ kind: 'status', text: 'context compacted' }); }
        else if (m.subtype === 'session_state_changed') this._state(m.state);
        else if (m.subtype === 'background_tasks_changed') this._tasks(m.tasks);
        // its commands and skills are others than at its start: the whole list, as _commands gives it
        else if (m.subtype === 'commands_changed' && Array.isArray(m.commands)) this.emit({ kind: 'commands', list: m.commands });
        else if (m.subtype === 'model_refusal_fallback') this._fellBack(m);
        // usage credits that run out in a fast turn: Claude Code runs each refused request again at standard speed and,
        // in a session of the Agent SDK, keeps fast mode on and goes on saying so (fastSaid): this notice, once a turn,
        // is its only word of it (its fast mode page, 2026-12; read in the 2.1.321 program, not tried). It is passed on
        // as the refusal it is, at once, whatever change is on its way, being of the account and not of the turn
        else if (m.subtype === 'notification' && m.key === 'fast-mode-overage-rejected') this.emit({ kind: 'fast', state: 'off', why: 'extra_usage_disabled' });
        return;
      case 'stream_event': {
        const ev = m.event || {};
        // a response has begun: the request that brought it read (or wrote) the prompt cache, so the cache is warm from now.
        // Said per request, not per turn: a turn can run for many minutes, and the clock restarts with each of its requests.
        // A subagent's requests are another conversation's cache and do not count.
        if (ev.type === 'message_start' || ev.type === 'message_delta' || ev.type === 'message_stop') {
          // One response's token counts, for the host to price on a gateway. They are final only when the response ends: a
          // gateway in front of another vendor's model sends zeros at the start and the real counts in the closing delta
          // (seen through LiteLLM: 0 written at the start, 92,842 at the end), so each field is the largest seen. Kept per
          // conversation, since a subagent's responses stream alongside the main thread's.
          const key = m.parent_tool_use_id || '', open = (this.reqUsage = this.reqUsage || new Map());
          const u = ev.type === 'message_start' ? ev.message && ev.message.usage : ev.usage;
          if (ev.type === 'message_start') open.set(key, {});
          const acc = open.get(key);
          if (acc && u) {
            const top = (k, v) => { if (typeof v === 'number' && v > (acc[k] || 0)) acc[k] = v; };
            top('input', u.input_tokens); top('cache_write', u.cache_creation_input_tokens); top('cache_read', u.cache_read_input_tokens); top('output', u.output_tokens);
            top('cache_write_1h', u.cache_creation && u.cache_creation.ephemeral_1h_input_tokens);
          }
          if (ev.type === 'message_stop' && acc) { open.delete(key); this.emit({ kind: 'usage', usage: { input: acc.input || 0, cache_write: acc.cache_write || 0, cache_read: acc.cache_read || 0, output: acc.output || 0, cache_write_1h: acc.cache_write_1h || 0 } }); }
          if (ev.type === 'message_start' && !m.parent_tool_use_id) this.emit({ kind: 'responded', at: Date.now() });
          return;
        }
        if (ev.type === 'content_block_delta' && ev.delta && ev.delta.type === 'text_delta') { this.live += ev.delta.text; this.emit({ kind: 'delta', text: ev.delta.text }); }
        else if (ev.type === 'content_block_start' && ev.content_block && ev.content_block.type === 'tool_use') this.emit({ kind: 'tool_start', name: ev.content_block.name });
        return;
      }
      case 'assistant': {
        if (!m.parent_tool_use_id && m.uuid) this.turnLast = m.uuid;   // the turn's last main-conversation message, for a fork up to it (the result's `at`)
        const blocks = (m.message && m.message.content) || [];
        const texts = [];
        for (const b of blocks) {
          if (b.type === 'text') texts.push(b.text);
          else if (b.type === 'tool_use') this.emit({ kind: 'tool_use', id: b.id, name: b.name, input: b.input, sub: !!m.parent_tool_use_id });   // sub: a sub-agent's call, not the main conversation's
          else if (b.type === 'thinking') this.emit({ kind: 'thinking', text: b.thinking || '' });
          // the API retried a refused response on another model itself: the answer says so before Claude Code does, which is
          // only when the turn ends (model_refusal_fallback, _fellBack). `early`: the move, without the notice
          else if (b.type === 'fallback' && b.to && b.to.model) this.emit({ kind: 'fallback', from: String((b.from && b.from.model) || ''), to: String(b.to.model), scope: m.parent_tool_use_id ? 'local' : 'session', category: b.trigger && typeof b.trigger.category === 'string' ? b.trigger.category : '', text: '', early: true });
        }
        // why the account couldn't answer, just before the words that say so: a tab can act on it and not show them
        const refusal = refusalOf(m, this.limitLast);
        if (refusal) this.emit({ kind: 'refusal', refusal, words: texts.join('\n'), sub: !!m.parent_tool_use_id });
        // Claude Code refused the login it holds (expired past renewal, revoked): its message says so, as the API's error
        if (!m.parent_tool_use_id && m.error === 'authentication_failed') this.emit({ kind: 'loginFailed', text: texts.join('\n') });
        if (texts.length) { this.lastAnswer = texts.join('\n'); this.emit(Object.assign({ kind: 'text', text: this.lastAnswer }, m.parent_tool_use_id ? { sub: true } : {})); }
        this.live = '';
        if (!m.parent_tool_use_id) this._answered(m);
        return;
      }
      case 'user': {
        if (!m.parent_tool_use_id && m.uuid) this.turnLast = m.uuid;
        const blocks = (m.message && Array.isArray(m.message.content)) ? m.message.content : [];
        for (const b of blocks) if (b.type === 'tool_result') {
          const c = Array.isArray(b.content) ? b.content.map((x) => x.text || '').join('\n') : String(b.content || '');
          this.emit({ kind: 'tool_result', id: b.tool_use_id, text: c.slice(0, 4000), truncated: c.length > 4000, isError: !!b.is_error });
          // an output the secret check replaced (secretHooks): when what Claude Code passed on still holds a value it found,
          // Claude Code did not take the replacement, and the agent has seen it. The result is read once, whatever the
          // number of values (holdsAnyOf). The values are dropped either way.
          const sent = this.replaced.get(b.tool_use_id);
          if (sent) {
            this.replaced.delete(b.tool_use_id);
            if (sent.holds(c)) this.emit(secretFound('notReplaced', sent.tool, sent.found, sent.where));
          }
        }
        return;
      }
      case 'result':
        // queued messages run next, without going idle; so does a background task's notification, which Claude Code takes up
        // as a turn of its own the moment this one ends. Its word decides when it gives one: running until it says idle
        this.running = this.pending > 1 || this.said === 'running';
        this.pending = Math.max(0, this.pending - 1);
        this.limitLast = null;   // the next turn's refusal is another one
        this.emit({ kind: 'responded', at: Date.now() });   // the prompt cache is warm from now
        this._context();
        fastSaid(this, m);
        const cost = typeof m.total_cost_usd === 'number' ? m.total_cost_usd : undefined;
        const costTurn = cost !== undefined && this.lastCost !== null ? Math.max(0, cost - this.lastCost) : undefined;
        if (cost !== undefined) this.lastCost = cost;
        const models = this.answers ? [...new Set(this.answers.values())] : [];   // the models whose responses answered the turn
        this.answers = null; this.frames = null;
        const at = this.turnLast || undefined; this.turnLast = null;
        // a turn Claude Code answered with an error of its own making (is_error: a session it won't continue, say) failed, in
        // its words, though it ran to its end
        const ok = m.subtype === 'success' && !m.is_error;
        // a turn Claude Code began by itself, for work in the background that ended, and ended without asking the
        // model: a tab of a group has nothing to show of it (note 232)
        const unasked = ok && m.num_turns === 0 && !!m.origin && m.origin.kind === 'task-notification';
        this.emit(Object.assign({ kind: 'result', ok, ...(unasked ? { unasked } : {}), cost, costTurn, duration_ms: m.duration_ms, turns: m.num_turns, usage: m.usage && { input: m.usage.input_tokens, cache_read: m.usage.cache_read_input_tokens, cache_write: m.usage.cache_creation_input_tokens, output: m.usage.output_tokens }, error: ok ? undefined : m.result || (m.subtype !== 'success' ? m.subtype : undefined), at, session: m.session_id || this.sessionId }, models.length ? { models } : {}));
        if (!this.running) this.emit({ kind: 'busy', busy: false });
        return;
      case 'system_commands': return;
      case 'rate_limit_event': {
        const said = limitSaid(m.rate_limit_info);
        if (said) { this.limitLast = said; this.emit({ kind: 'limit', ...said }); }
        return;
      }
      default:
        return;
    }
  }

  /**
   * While a turn is running, a message is queued: Claude Code takes it up as soon as the current turn ends.
   * @param {string} text
   * @param {{mime: string, data: string}[]} [images]  base64, placed before the text, where the model reads them best
   * @param {{text: string, tag?: string, files?: string[], by?: string}} [shown]  what the transcript shows, when that
   *   differs (IDE context is attached to the message but not repeated in the transcript); `by`: which page of another
   *   window wrote it (extension.js, byOf)
   * @param {{qid?: string, unseen?: boolean}} [o]  `qid`: the bubble it has in the transcript already, a queued one
   *   until a turn takes it up; `unseen`: the transcript isn't told of it (no `user` event)
   * @returns {string} the id it goes under, which the conversation's file has too; '' when there is nothing to send
   */
  send(text, images, shown, { qid, unseen } = {}) {
    text = String(text || '');
    const pics = Array.isArray(images) ? images : [];
    if (!text.trim() && !pics.length) return '';
    const queued = this.running;
    // Claude Code can be asked to drop a queued message by its id, and says by it when a turn takes it up. The id is
    // new each time, for a message sent again too: Claude Code passes over one whose id it has had before, without a
    // word. So a queued message's bubble has an id of its own, which it keeps, and sentAs the one it went under last
    const id = randomUUID(), bubble = qid || (queued && !unseen ? randomUUID() : '');
    this.pending++;
    this.running = true;
    if (!unseen) this.emit(Object.assign({ kind: 'user', text: shown ? shown.text : text, queued }, bubble ? { qid: bubble } : {}, pics.length ? { images: pics.length } : {}, shown && shown.tag ? { tag: shown.tag } : {}, shown && shown.files ? { files: shown.files } : {}, shown && shown.by ? { by: shown.by } : {}));
    this.emit({ kind: 'busy', busy: true });
    const content = pics.map((p) => ({ type: 'image', source: { type: 'base64', media_type: p.mime, data: p.data } }));
    if (text.trim()) content.push({ type: 'text', text });
    if (bubble) { this.waiting.push(bubble); this.sentAs.set(bubble, id); }
    this.queue.push({ type: 'user', session_id: this.sessionId || '', parent_tool_use_id: null, priority: queued ? 'next' : undefined, message: { role: 'user', content }, uuid: id });
    return id;
  }

  /**
   * Take a queued message back, by its bubble's id, before a turn takes it up: from perch's own input stream if Claude
   * Code has not been handed it yet, else from Claude Code's queue (`cancel_async_message`, which Claude Code answers
   * with whether it was still there). @returns {Promise<{ok: boolean, why?: 'taken'|'unsupported'}>} taken: a turn has
   *   taken it up already; unsupported: this Claude Code cannot be asked, and the message stays queued
   */
  async unqueue(qid) {
    if (!this.waiting.includes(qid)) return { ok: false, why: 'taken' };
    let ok = false, why = 'taken';
    const { items } = this.queue, id = this.sentAs.get(qid), k = items.findIndex((x) => x && x.uuid === id);
    if (k >= 0) {
      // the next turn was to be this message's, as Claude Code has none unanswered: a Stop kept for that turn goes too
      if (k === 0 && this.pending === items.length) this.stopAsked = false;
      items.splice(k, 1); ok = true;
    }
    else if (this.query && typeof this.query.cancelAsyncMessage === 'function') { try { ok = !!(await this.query.cancelAsyncMessage(id)); } catch (_) { why = 'unsupported'; } }
    else why = 'unsupported';
    const i = this.waiting.indexOf(qid);
    if (i >= 0 && (ok || why === 'taken')) this.waiting.splice(i, 1);   // either way it waits no longer; an unsupported cancel leaves it waiting
    if (ok) {
      // one that Claude Code never had leaves no turn, unless it says that one runs
      this.pending = Math.max((k < 0 ? this.running : hasTurn(this)) ? 1 : 0, this.pending - 1);
      // was it all there was to do, no turn's end will say that the tab is idle. Said once whoever took it back has the
      // answer, unless something has begun by then
      setImmediate(() => { if (this.running && !this.pending && !hasTurn(this)) { this.running = false; this.emit({ kind: 'busy', busy: false }); } });
    }
    return ok ? { ok } : { ok, why };
  }

  /**
   * Stops the current turn, and the tasks running in the background with it. A message queued in Claude Code is not
   * dropped: it runs next (the answer to the stop lists it, `still_queued`). Claude Code has nothing to stop yet before
   * its process is there, nor while no turn runs and the next one's message waits for the look before it: that turn is
   * stopped as it starts (_state).
   */
  async interrupt() {
    if (!this.running) return;
    if (!this.query || (this.queue.held.length && !hasTurn(this))) { this.stopAsked = true; return; }
    try { await this.query.interrupt(); } catch (_) { /* older CLI */ }
  }
  /**
   * Stops one task running in the background (Sean, 2026-12-18: "do we have no way to stop background work?"), by the id
   * Claude Code listed it with (_tasks): its stop_task. The task leaves the next list Claude Code sends; the turn and the
   * other tasks go on. @returns {Promise<{ok: boolean, why?: string}>} why: 'unsupported' when there is no process to ask
   *   or the SDK has no such call, 'ended' when the process has ended, else Claude Code's own words for its refusal
   */
  async stopTask(id) {
    if (!this.query || typeof this.query.stopTask !== 'function') return { ok: false, why: 'unsupported' };
    if (!this.alive) return { ok: false, why: 'ended' };
    try { await this.query.stopTask(String(id)); return { ok: true }; } catch (err) { return { ok: false, why: String((err && err.message) || err) }; }
  }
  // The selectors in the panel already show mode, effort, and model, so a successful change is silent. One made before the
  // process is there (its session's transcript is being trimmed, or a gateway's addresses asked) is how it starts, and one
  // that has ended is asked nothing: the next starts so.
  /**
   * Puts the process in `mode`, and tells whether the tab is in that from now on; where it isn't, the reason is said. It
   * is too where not this process but the tab's next will be, which starts in the tab's mode: where this one ends or is
   * let go before it answers, and in Bypass, which Claude Code refuses for good to a process that wasn't started for it
   * (noBypass). But as root none that is started for it runs, so there it is refused.
   * @returns {Promise<boolean>}
   */
  async setPermissionMode(mode) {
    if (!this.query || this.ended) { this.opts.permissionMode = mode; return true; }
    try { await this.query.setPermissionMode(mode); return true; } catch (err) {
      await new Promise(setImmediate);   // what the process leaves unanswered is refused just before its run is over
      if (this.ended || this.abort.signal.aborted) return true;
      let why = String(err.message || err);
      if (mode === 'bypassPermissions' && this.noBypass && (err.errorCode === 'bypass_not_launched' || /not launched/.test(why))) {
        if (!asRoot(processEnv(this.opts))) return true;
        why = 'Claude Code does not run in Bypass as root';
      }
      this.emit({ kind: 'error', text: 'could not set mode: ' + why });
      return false;
    }
  }
  /** Live, session-scoped: the same layer /effort uses. An empty value returns to the model's default. */
  async setEffort(level) {
    if (!this.query || this.ended) { this.opts.effort = level; return; }
    try { await this.query.applyFlagSettings({ effortLevel: level || null }); } catch (err) { this.emit({ kind: 'error', text: 'could not set effort: ' + String(err.message || err) }); }
  }
  /**
   * Fast mode on or off for this session (the footer's toggle): Claude Code's own switch, in the session's flag
   * settings, as effort is. Claude Code takes the change at once, while a turn runs too, and a turn runs at the speed
   * it began with: so it is from the next turn (read in the Claude Code 2.1.321 program, not tried). Asked on while it
   * is on (the tab has moved to another model), it goes off first: Claude Code turns it on for Fable 5.2 only when it is
   * turned on while the session runs that model, and a flag already on is no change to it.
   *
   * Each change is sent as it is asked, both steps of an on from on too, with no wait for an answer between them: Claude
   * Code takes changes in the order they come, one that comes while a change of model is still on its way behind that
   * one. So it has the tab's changes in their order, and the last one stands, however many are unanswered. Before the
   * process is there, it starts so; one that has ended is asked nothing, and the next starts so.
   *
   * A change Claude Code takes is not said: the tab that asked knows what it asked, and how it stands since Claude Code
   * says itself, with the next turn (fastSaid). One it does not take is said as a `fast` event with `why` 'error' and
   * its words; how the switch stands is then not known, and is taken as on, so the next on starts from off.
   */
  async setFast(on) {
    on = !!on;
    if (!this.query || this.ended) { this.fastFlag = on; return; }
    const steps = on && this.fastFlag ? [false, true] : [on];
    this.fastFlag = on;
    this.fastAsks++; this.fastStale = this.running ? 'turn' : 'result';
    const answers = await Promise.allSettled(steps.map(async (fastMode) => this.query.applyFlagSettings({ fastMode })));
    this.fastAsks--;
    const refused = answers.find((a) => a.status === 'rejected');
    if (refused) {
      this.fastFlag = true;
      this.emit({ kind: 'fast', state: '', why: 'error', text: String((refused.reason && refused.reason.message) || refused.reason) });
    }
  }
  /**
   * Live: applies from the next request, and the context figure is asked for again, which names the model now running
   * and its window. An empty value returns the session to Claude Code's own default model: its built-in one, not
   * ANTHROPIC_MODEL or the settings' model, which only decide what a session starts on.
   */
  async setModel(model) {
    if (!this.query || this.ended) { this.opts.model = model; return; }
    try { await this.query.setModel(model || undefined); } catch (err) { this.emit({ kind: 'error', text: 'could not set model: ' + String(err.message || err) }); return; }
    this._context();
  }

  /** Each MCP server of this process, as Claude Code reports it: [{ name, status }], or [] when it cannot say. */
  async mcpStatus() {
    if (!this.query || typeof this.query.mcpServerStatus !== 'function') return [];
    try { return ((await this.query.mcpServerStatus()) || []).map((x) => ({ name: String(x.name || ''), status: String(x.status || '') })); } catch (_) { return []; }
  }

  /**
   * Name the session through its running process (the rename_session control request, as a rename the user made in the
   * host). The process keeps a session's name and writes it to the transcript again after every turn: a name written to
   * the file from outside lasts only until the next turn, and the process's own name comes back (Sean, 2026-11-29).
   * `Query.renameSession` is in the SDK but not in its types, so it is looked for.
   * @returns {Promise<boolean>} false when no process is running or this SDK has no such call; throws if it refuses
   */
  async rename(title) {
    if (!this.query || !this.alive || !this.sessionId || typeof this.query.renameSession !== 'function') return false;
    await this.query.renameSession(title, this.sessionId);
    return true;
  }

  dispose() { this.queue.close(); this.abort.abort(); if (this.relay) { this.relay.stop(); this.relay = null; } this.dropSettings(); }
}

const EXIT_MS = 6000;   // the SDK kills its process 5 s after telling it to end
/**
 * The process of the SDK's `query` has exited, or was given EXIT_MS to, which `trace` is told, as the conversation may
 * lose something then. The SDK itself waits for it 2 s, and one told to end in the middle of an answer can write to its
 * session's file for longer (note 232). It gives the process no public name: where there is none to see, nothing is
 * waited for.
 */
async function exited(query, trace = () => {}) {
  const child = query && query.transport && query.transport.process;
  if (!child || child.exitCode != null || child.signalCode != null) return;
  let timer;
  await new Promise((resolve) => {
    timer = setTimeout(() => {
      trace(`its process hasn't exited ${EXIT_MS / 1000} s after its last message; nothing waits for it any longer`);
      resolve();
    }, EXIT_MS);
    if (timer.unref) timer.unref();
    child.once('exit', resolve);
  });
  clearTimeout(timer);
}

/**
 * The transcript of the session a tab goes on with, trimmed before the tab's process starts on it if it is big and old
 * (opts.trim, trimTranscripts.js). A trim is said in the tab, and one that can't be done, which stops nothing.
 * @returns {Promise<object>} the hooks that tell the agent where the older parts of its session are, when it has some: after a
 *   compaction, whose summary names the session's own file as the whole of it, and, after a trim now, with the first message.
 *   (Claude Code runs a SessionStart hook of the Agent SDK's after a compaction, and none as a session goes on: seen in 2.1.321.)
 */
async function trimFirst(agent, env) {
  const { cwd, resume, fork, trim: { config } } = agent.opts, on = config();
  // Claude Code has a cut of its own, at every compaction, and it keeps nothing of what it cuts off
  if (on.enabled) env.CLAUDE_CODE_TRANSCRIPT_LOCAL_GC = '0';
  if (!resume || fork) return {};
  const home = typeof env.CLAUDE_CONFIG_DIR === 'string' ? path.resolve(cwd, env.CLAUDE_CONFIG_DIR) : path.join(os.homedir(), '.claude');
  const file = claudeFiles(home)(resume, cwd); if (!file) return {};
  const say = (text, more) => agent.emit({ kind: 'note', text, ...more });
  let cut = null;
  try { cut = await trim(file, on); } catch (err) { say(`This session's transcript could not be trimmed: ${err.message}. Nothing in it is lost.`, { level: 'warn' }); }
  if (cut) say(`This session's transcript was ${Math.round(cut.was / MB)} MB and is now ${Math.round(cut.is / MB)} MB. What was said up to ${cut.day} is in ${cut.part}`);
  if (!(await keptOf(file)).length) return {};
  const tell = async (hookEventName, input) => { const text = await told(input); return text ? { hookSpecificOutput: { hookEventName, additionalContext: text } } : {}; };
  let first = !!cut;
  return {
    SessionStart: [{ matcher: 'compact', hooks: [async (input) => tell('SessionStart', input)] }],
    ...(cut ? { UserPromptSubmit: [{ hooks: [async (input) => { if (!first) return {}; first = false; return tell('UserPromptSubmit', input); }] }] } : {}),
  };
}

const NO_REPOS = { folders: [], agents: {}, settings: null, stamp: '' };
/**
 * What the process is given of the user's repos (opts.repos), whose `start` keeps to a limit of its own. Where that
 * can't be had the tab starts without it, and the output says why.
 */
async function startRepos({ opts: { repos, trace = () => {} } }) {
  try { return await repos.start(); }
  catch (err) { trace(`this chat starts without the repos' skills: ${String((err && err.message) || err)}`); return NO_REPOS; }
}

/**
 * What Claude is told beside an answer of the company's search for skills (opts.skillSearch): the answer stays as it
 * is. Where that can't be said, the output says why.
 */
function searchHooks({ skillSearch: { tool, line }, trace = () => {} }) {
  const beside = async ({ tool_response: response }) => {
    let text = '';
    try {
      const { texts, fields } = answerParts(response);
      text = line(texts.filter((_, i) => fields[i] !== 'type'));
    } catch (err) { trace(`which of the company's skills this chat has itself can't be said: ${String((err && err.message) || err)}`); }
    return text ? { hookSpecificOutput: { hookEventName: 'PostToolUse', additionalContext: text } } : {};
  };
  return { PostToolUse: [{ matcher: `^${tool}$`, hooks: [beside] }] };
}

/**
 * Fast mode as Claude Code says it stands, at a turn's start (init) and at its end (result): an event of kind `fast`,
 * `state` 'on', 'cooldown' (paused after a rate limit, back by itself) or 'off', and `why` its reason for off, when it
 * gives one ('extra_usage_disabled', 'preference', …). Both are of the turn as it began (read in the Claude Code
 * 2.1.321 program: a turn takes fast mode as it stands at its start, some way before its first message goes out), so
 * a turn is a word of a change only if it began after it. Nothing is passed on while a change is on its way
 * (setFast), nor anything of the turn under way, or sent and not begun, when the change was asked: it may have begun
 * before the change, whenever its first message and its result are read. Asked with no turn under way, a result
 * that comes before a turn has started is not passed on either. The first turn after says how it stands.
 */
function fastSaid(agent, m) {
  if (agent.fastAsks) return;
  const ends = m.type === 'result';
  if (agent.fastStale === 'turn') { if (ends) agent.fastStale = ''; return; }
  if (agent.fastStale && ends) return;
  agent.fastStale = '';
  if (typeof m.fast_mode_state !== 'string') return;
  agent.emit({ kind: 'fast', state: m.fast_mode_state, why: typeof m.fast_mode_disabled_reason === 'string' ? m.fast_mode_disabled_reason : '' });
}

/**
 * Whether a turn runs, by Claude Code's last word; one that waits for the user's answer does. The agent's own `running`
 * is true from the moment a message is sent.
 */
function hasTurn(agent) { return agent.said === 'running' || agent.said === 'requires_action'; }

/** Whether Claude Code compacts the conversation now: the tab is told once as it starts and once as it ends. */
function compacting(agent, on) {
  if (!!agent.compacting === on) return;
  agent.compacting = on;
  agent.emit({ kind: 'compacting', on });
}

/**
 * What canUseTool answers Claude Code for the user's choice. A question's answers go back in the tool's input. A "no"
 * from the user (Deny, or Skip on a question) ends the turn, as Claude Code's own terminal does: without `interrupt` the
 * model goes on working after the refusal, and the tab spins until Stop (seen 2026-11-12). It ends that turn only: what
 * else is stopped, and when, is `_ask`'s. A refusal Perch makes itself (`message`: the tab restarted or closed) only
 * says why.
 * @param {{ decision: string, answers?: Record<string,string>, message?: string }} ans
 */
function permissionResult(toolName, input, ans, suggestions) {
  const question = toolName === 'AskUserQuestion' && input && Array.isArray(input.questions);
  if (question && ans.decision === 'answer' && ans.answers) return { behavior: 'allow', updatedInput: Object.assign({}, input, { answers: ans.answers }) };
  if (!question && ans.decision === 'allow') return { behavior: 'allow', updatedInput: input };
  if (!question && ans.decision === 'always') return { behavior: 'allow', updatedInput: input, updatedPermissions: suggestions || [] };
  if (ans.message) return { behavior: 'deny', message: ans.message };
  return { behavior: 'deny', message: question ? 'The user did not answer.' : 'Denied by user in perch', interrupt: true };
}

/**
 * Whether Claude Code routes this ask to a person, so that no switch may answer it (note 710), from canUseTool's options:
 * an ask rule of the user's (`matchedAskRule`, or reason `rule`), a hook's ask, a safety check, a sandbox override, the
 * classifier's hand-off, or an ask that needs the user or opens on No. A compound command's reason has text only when a
 * safety check is nested in it, and says nothing of an ask rule that caught one of its parts: `_ask` looks for that itself
 * (askRules.js). A reason not known to be answerable asks too: a wrong ask only shows the card.
 * But Claude Code's check of which file `tool` writes (Edit, Write, MultiEdit, NotebookEdit) is the switches' (Sean,
 * 2026-12-01: "we have our own permission configuration screen") when its lists alone explain that file: its two texts
 * (WRITE_CHECKS, Claude Code 2.1.332), whole, about a file in `input` they name. Whether that file is covered is what the
 * switches judge. A file its lists do not explain (Claude Code's mods and plugins, which it calls sensitive files too), a
 * link on the way (blockedPath, or a sentence after the text) and any other check, one with no text included, stay a
 * person's.
 */
const ANSWERABLE = new Set(['mode', 'workingDir', 'asyncAgent', 'other']);
/**
 * The asks whose reason the card shows, in its own words: a hook's (the secret check's: what the call would show the
 * agent), and Claude Code's safety check, alone or nested in a compound command, whose reason has text only then (note
 * 710, "A safety check's card"). These are a person's to judge (personOnly), and only the reason says what to judge.
 */
const SAYS_WHY = new Set(['hook', 'safetyCheck', 'subcommandResults']);

// Claude Code 2.1.332's lists (its n0s, bp and JMo) and its fold of a name before it compares one (qa): any case, ı as i
// and ſ as s, without marks that do not show, a stream (`:x`) or dots and spaces at the end.
const CC_FOLDERS = ['.git', '.vscode', '.idea', '.husky', '.cargo', '.devcontainer', '.yarn', '.mvn'];   // and .claude, below
const CC_FILES = new Set(['.gitconfig', '.gitmodules', '.bashrc', '.bash_profile', '.zshrc', '.zprofile', '.profile', '.zshenv',
  '.zlogin', '.zlogout', '.bash_login', '.bash_aliases', '.bash_logout', '.envrc', '.ripgreprc', '.mcp.json', '.claude.json', '.npmrc',
  '.yarnrc', '.yarnrc.yml', '.pnp.cjs', '.pnp.loader.mjs', '.pnp.js', '.pnp.data.json', '.pnpmfile.cjs', 'bunfig.toml', '.bunfig.toml',
  '.bazelrc', '.bazelversion', '.bazeliskrc', '.pre-commit-config.yaml', 'lefthook.yml', '.lefthook.yml', 'lefthook.yaml',
  '.lefthook.yaml', 'gradle-wrapper.properties', 'maven-wrapper.properties', '.devcontainer.json', 'pyrightconfig.json']);
const CLAUDE_OWN = ['skills', 'agents', 'commands'];
function ccName(n) {
  const s = n.toLowerCase().replace(/\u0131/g, 'i').replace(/\u017f/g, 's');
  return s.replace(/[\u200c-\u200f\u202a-\u202e\u206a-\u206f\ufeff]/g, '').replace(/:.*$/, '').replace(/[. ]+$/, '') || s;
}
/** Whether Claude Code's lists make `p` a sensitive file however it runs: a .claude folder's skills, agents and commands
 *  are such for some runs, and its worktrees and scheduled_tasks.json for none, so none of these counts. */
function sensitiveByList(p) {
  const names = p.split('/').map(ccName);
  for (let i = 0; i < names.length; i++) {
    const name = names[i], next = names[i + 1];
    if (CC_FOLDERS.includes(name) || (name === '.config' && next === 'git')) return true;
    if (name === '.claude' && !(CLAUDE_OWN.includes(next) || next === 'worktrees' || (next === 'scheduled_tasks.json' && i + 2 === names.length))) return true;
  }
  const last = p.split('/').pop();
  return last !== '' && CC_FILES.has(ccName(last));
}
/** Whether `p` is a settings file of a .claude folder (settings.json, settings.local.json), or in its skills, agents or
 *  commands: what Claude Code's other text says of a repository's .claude. */
function settingsByList(p) {
  const names = p.split('/').map(ccName), k = names.length;
  if (names[k - 2] === '.claude' && (names[k - 1] === 'settings.json' || names[k - 1] === 'settings.local.json')) return true;
  return names.some((name, i) => name === '.claude' && CLAUDE_OWN.includes(names[i + 1]) && i + 2 < k);
}
const WRITE_CHECKS = [
  [/^Claude requested permissions to edit .+ which is a sensitive file\.$/, sensitiveByList],
  [/^Claude requested permissions to write to .+, but you haven't granted it yet\.$/, settingsByList],
];
/** The file `tool` writes, as named and made plain (Claude Code may judge either), both explained by the lists its text names. */
function explainedByList(text, tool, input) {
  const p = input && (tool === 'NotebookEdit' ? input.notebook_path : input.file_path);
  const check = typeof p === 'string' && p !== '' && WRITE_CHECKS.find(([re]) => re.test(text));
  return !!check && [p, path.normalize(p)].every(check[1]);
}
function personOnly(o, tool, input) {
  o = o || {};
  if (o.matchedAskRule || o.requiresUserInteraction || o.defaultToNo) return true;
  const t = o.decisionReasonType;
  if (t === undefined || t === null) return false;
  if (t === 'subcommandResults') return !!o.decisionReason;
  if (t === 'safetyCheck' && EDIT_TOOLS.has(tool) && !o.blockedPath && explainedByList(o.decisionReason, tool, input)) return false;
  return !ANSWERABLE.has(t);
}

/**
 * Where a tab on the gateway sends its requests: the first of the company's addresses (`candidates`) that gives any
 * answer to GET /v1/models now, at most 3 s each (gatewayCheck.probeBaseUrls), else the gateway file's (`target`), so a
 * tab off the VPN with no address answering starts all the same. `onProbed` is told the address a probe found.
 * @param {{ target: string, candidates?: string[], key?: string }} gateway
 * @param {{ fetch?: Function, onProbed?: (baseUrl: string) => void }} [opts]
 * @returns {Promise<string>}
 */
async function resolveGatewayTarget(gateway, { fetch, onProbed } = {}) {
  const g = gateway || {};
  const candidates = Array.isArray(g.candidates) ? g.candidates.filter((u) => typeof u === 'string' && u) : [];
  if (!candidates.length) return g.target;
  const found = await probeBaseUrls(candidates, { key: g.key || '', fetch });
  if (!found) return g.target;
  if (onProbed) { try { onProbed(found); } catch (_) { /* a listener's failure is not the tab's */ } }
  return found;
}

/**
 * The secret check's event (note 720): what it found in a tool's output, and what became of it. It names rules, never
 * values: `rules` the ids, each once, in the order found, and `names` the same rules' names; `where` the lines saying
 * where the values were, each shown as its rule and length; `allow` each value's SHA-256 with its rule and length, to
 * offer Not a secret. `why` for an output not checked (size or error), and for one the agent may have seen (time: Claude
 * Code stopped waiting).
 * The values themselves ride along for the tab's Show (`values`, each with its rule), and only for the tab to keep in
 * memory: not enumerable, so no copy, message or log of the event carries them.
 */
function secretFound(outcome, tool, found, where, why) {
  const rules = [], names = [];
  for (const f of found) if (!rules.includes(f.rule)) { rules.push(f.rule); names.push(f.name); }
  const ev = Object.assign({ kind: 'secretFound', outcome, tool, rules, names, where, allow: allowMarks(found) }, why ? { why } : {});
  return Object.defineProperty(ev, 'values', { value: foundValues(found) });
}

/**
 * What a result passed on is compared with, to tell whether it still holds a value found: the values, and each line of
 * 16 or more characters of a value over several lines. A file reaches the agent with its lines numbered (Read), so a key
 * over several lines is passed on line by line. At most twice the values' length, so the comparison stays linear.
 */
function valuesAndLines(found) {
  return found.flatMap((f) => (/[\r\n]/.test(f.value) ? [f.value, ...f.value.split(/\r\n|\r|\n/).filter((l) => l.length >= 16)] : [f.value]));
}

/**
 * Those of `values` no string of `texts` holds: each text read once when none does (holdsAnyOf), else each half of the
 * values the same way, so a few values still held cost a few readings more.
 */
function heldByNone(values, texts) {
  if (!values.length || !texts.some(holdsAnyOf(values))) return values;
  if (values.length === 1) return [];
  const half = values.length >> 1;
  return [...heldByNone(values.slice(0, half), texts), ...heldByNone(values.slice(half), texts)];
}

/** Whether `r` is a window's reply to a hide of `count` texts: as many strings, a notice (null or a string), what it held. */
function hideReply(r, count) {
  return !!r && typeof r === 'object'
    && Array.isArray(r.texts) && r.texts.length === count && r.texts.every((t) => typeof t === 'string')
    && (r.notice === null || typeof r.notice === 'string')
    && Array.isArray(r.held) && r.held.every((x) => !!x && typeof x === 'object' && typeof x.value === 'string' && typeof x.rule === 'string');
}

/**
 * The secret check in a tab's own Claude Code (note 720): hooks the Agent SDK calls in this process. Each call reads the
 * tab's settings (`opts.toolCheck.config()`).
 * - Before Bash, Read and the write tools: a call that reads a secret store or a credential file, or that matches one of
 *   the user's expressions, asks (`pendingAsks`). Its output passes only once the user says yes on the card (`_ask` moves
 *   it to `asked`); a call that runs with nobody's yes, in a mode that skips asks, is checked. A write that would put a
 *   placeholder back is refused.
 * - Before an MCP tool that changes something (Sends): it asks when its input holds a named rule's value, or the session
 *   has read someone else's text, as an MCP tool's answer, a WebFetch, a WebSearch or a Read or Grep of the copies marks it
 *   (in `opts.toolCheck.dir`, the program's folder, so a terminal resuming the session has the mark too). Its yes lets
 *   no output through: the yes is for what goes out.
 * - After any tool but an MCP server's answer: a named rule's value has the output withheld and the turn end at that
 *   call (`continue: false`, so background tasks go on); random-looking strings alone are hidden where they are. A
 *   failed tool's error is checked as an output is (but for a write's, which repeats the agent's own input). It cannot
 *   be replaced, nor can any output of a Claude Code too old to take a replacement (`ccVersion`, from its start
 *   message): a named value interrupts the turn instead (`heldBack`), and random-looking strings pass, said so
 *   (`unhidden`).
 * - After an MCP server's answer (mcpAnswer, note 723): hidden as aw-mcp-filter hides one, and the turn goes on. Its
 *   strings (answerParts) go to the look, then to the window's hide (`opts.toolCheck.hide`), with each string's field,
 *   the item they came from and the look's finds: the window hides them as one unit, ids kept, each value with its
 *   handle, and holds what it hid under this tab. Its reply goes back in the output's own shape, its notice first.
 *   With no reply that is one, the tab hides them itself (hideHere), without handles, by the user's exceptions
 *   (`opts.toolCheck.exceptions`, else the config's own) and the look's finds. A failed call's error, and any answer of
 *   a Claude Code too old to take a replacement, cannot be replaced: what the tab would hide decides, neither the look
 *   nor the window asked, a named value interrupting the turn (`heldBack`) and random-looking strings passing, said so
 *   (`unhidden`). An answer past MAX_CHECK_CHARS in all is said not checked, and passes.
 * - A replaced output's values are kept (`replaced`), with a test for them that reads a text once (holdsAnyOf), until
 *   Claude Code passes its result on, for `_onMessage` to tell whether Claude Code took the replacement. A value over
 *   several lines counts by each of its lines too; one the replacement itself still holds (an MCP answer's value
 *   inside a longer word, where it is left) does not.
 * Each finding is an event of kind `secretFound`, told to the tab if it can be: the replacement, the values kept and the
 * stop never wait on it. Once Claude Code has stopped waiting for the hook (`signal`), the original output has passed on:
 * nothing is replaced, an output with more than random-looking strings found is said as one the agent may have seen
 * (`mayHaveSeen`, why `time`), naming its rules, and random-looking strings alone as not hidden. A held-back call is
 * stopped either way, as the stop is the protection there; the signal is read just before the stop, for the words only,
 * since the stop has Claude Code cancel the hook, which aborts the signal too. The signal is read once what Claude Code
 * sent meanwhile has been read; a cancel that comes later is not seen, and `notReplaced` remains the backstop, as the
 * result passed on then still holds a value. A hook never throws: a failure says the output could not be checked, and
 * lets the call through.
 * @param {ClaudeAgent} agent
 */
function secretHooks(agent) {
  const toolOf = (input) => (input && typeof input.tool_name === 'string' ? input.tool_name : '');
  // the finding, told to the tab if it can be: what protects the output (the replacement, the values kept, the stop) never
  // waits on it
  const say = (...finding) => { try { agent.emit(secretFound(...finding)); } catch (_) { /* the tab can't be told */ } };
  // a tab given no look of its own uses the windows'; one that did not load is said here, once
  if (!agent.opts.toolCheck.held && !lookForHeld) {
    try { agent.emit({ kind: 'note', level: 'warn', text: secretText.lookMissing({ why: lookMissing }) }); } catch (_) { /* the tab can't be told */ }
  }
  // Claude Code says it stopped waiting (`signal`) in a message on its output, and a message that came while the check
  // ran is read only when the event loop next polls for input. The first turn (setImmediate) ends before that poll; the
  // second, after it.
  const polled = () => new Promise((r) => setImmediate(r)).then(() => new Promise((r) => setImmediate(r)));
  // the call's id as its input says, else as Claude Code gives it beside the input
  const guarded = (fn) => async (input, toolUseId, options) => {
    try { return await fn(input, input.tool_use_id || toolUseId, options && options.signal); } catch (_) {
      say('unchecked', toolOf(input), [], [], 'error');
      return {};
    }
  };
  // Sends: where the session's mark is kept, and the session, as the hook's input names it, else as the tab has it
  const dir = () => agent.opts.toolCheck.dir;
  const sessionOf = (input) => (typeof input.session_id === 'string' && input.session_id) || agent.sessionId;
  const before = guarded(async (input, id) => {
    // whether the session read someone else's text is looked up for an MCP change only
    const outside = () => (dir() ? outsideOf(dir(), sessionOf(input)) : null);
    const asks = askFor(input.tool_name, input.tool_input, agent.opts.toolCheck.config(), { outside });
    if (!asks) return {};
    if (asks.decision === 'ask' && !asks.send && id) agent.pendingAsks.add(id);
    return { hookSpecificOutput: { hookEventName: 'PreToolUse', permissionDecision: asks.decision, permissionDecisionReason: asks.reason } };
  });
  // someone else's text came in: the session is marked, whatever the check finds in the output. A call that failed brought
  // none. A mark that can't be written loses the ask, never the check
  const mark = (input) => {
    try {
      const label = dir() && outsideSource(input.tool_name, input.tool_input, { home: os.homedir(), cwd: input.cwd || agent.opts.cwd });
      const cfg = label && agent.opts.toolCheck.config();
      if (cfg && cfg.enabled) markOutside(dir(), sessionOf(input), label);
    } catch (_) { /* not marked */ }
  };
  // what the windows hold, looked for in an output's strings: the tab's own look, else the windows'; a failed look finds
  // nothing
  const lookIn = async (strings) => {
    const look = agent.opts.toolCheck.held || lookForHeld;
    if (!look) return [];
    try { const got = await look(strings); return Array.isArray(got) ? got : []; } catch (_) { return []; }
  };
  // a named value in an output that can't be replaced: the turn is stopped. The signal is read before the stop: Claude
  // Code cancels the hooks it waits for when the turn is interrupted, this one too, so after the stop it is aborted
  // whatever came before. The stop, the protection here, is made whatever the signal says, and before the hook returns,
  // which Claude Code, while it waits, waits for; the signal only chooses the words.
  const holdBack = async (tool, found, where, late) => {
    const gone = await late();
    await agent._stop();
    if (gone) say('mayHaveSeen', tool, found, where, 'time'); else say('heldBack', tool, found, where);
    return {};
  };
  // the window's hide of an MCP answer's texts (`toolCheck.hide`): its reply when it is one; null for none, a throw, a
  // rejection or another reply
  const hideByWindow = async (texts, o) => {
    const hide = agent.opts.toolCheck.hide;
    if (typeof hide !== 'function') return null;
    try { const r = await hide(texts, o); return hideReply(r, texts.length) ? r : null; } catch (_) { return null; }
  };
  // an MCP server's answer (note 723), hidden as aw-mcp-filter hides one: by the window, else by the tab itself
  const answered = async (event, tool, toolInput, id, response, cfg, late) => {
    const parts = answerParts(response), texts = parts.texts, fields = parts.fields;
    if (texts.reduce((n, t) => n + t.length, 0) > MAX_CHECK_CHARS) { say('unchecked', tool, [], [], 'size'); return {}; }
    // the user's exceptions, as the window has them; asked only when the tab hides
    const exceptions = () => (typeof agent.opts.toolCheck.exceptions === 'function'
      ? agent.opts.toolCheck.exceptions() : { ignore: cfg.ignore, allowed: cfg.allowed });
    if (event !== 'PostToolUse' || !canHide(agent.ccVersion)) {
      // nothing can be replaced: what the tab would hide decides, nothing asked or held
      const { held } = hideHere(texts, { fields, exceptions: exceptions() });
      if (!held.length) return {};
      const found = foundOf(held), where = answerWhere(texts, held);
      if (!named(found)) { say('unhidden', tool, found, where); return {}; }
      return holdBack(tool, found, where, late);
    }
    const hits = await lookIn(texts);
    const { texts: hidden, notice, held } = (await hideByWindow(texts, { fields, where: { item: itemOf(tool, toolInput) }, hits }))
      || hideHere(texts, { fields, exceptions: exceptions(), hits });
    if (!held.length) return {};
    const found = foundOf(held), where = answerWhere(texts, held);
    // a replacement stands only while Claude Code still waits for it
    if (await late()) { if (named(found)) say('mayHaveSeen', tool, found, where, 'time'); else say('unhidden', tool, found, where); return {}; }
    // the test for the values, built here beside the hiding, so the result Claude Code passes on is read once
    // (_onMessage): of the values the replacement no longer holds
    if (id) agent.replaced.set(id, { tool, found, where, holds: holdsAnyOf(heldByNone(valuesAndLines(found), hidden)) });
    say('hidden', tool, found, where);
    return { hookSpecificOutput: { hookEventName: event, updatedToolOutput: parts.put(hidden, notice) } };
  };
  const after = (event) => guarded(async (input, id, signal) => {
    if (event === 'PostToolUse') mark(input);
    if (id) { agent.pendingAsks.delete(id); if (agent.asked.delete(id)) return {}; }   // asked, and the user said yes on the card
    const cfg = agent.opts.toolCheck.config(), tool = toolOf(input);
    if (!cfg || !cfg.enabled) return {};
    // a failed call's error is checked as an output is: not that of a write (its error repeats the agent's own input),
    // not past the size, each value once
    const response = event === 'PostToolUseFailure' ? (typeof input.error === 'string' ? input.error : '') : input.tool_response;
    // whether Claude Code has stopped waiting for this hook, so the original output has gone on to the agent
    const late = async () => { if (signal) await polled(); return !!(signal && signal.aborted); };
    if (mcpAnswer(tool, input.tool_input)) return answered(event, tool, input.tool_input, id, response, cfg, late);
    // what the windows hold, looked for in the same strings
    const strings = outputStrings(tool, response, cfg);
    const c = checkOutput(tool, response, cfg, strings ? await lookIn(strings) : []);
    if (c.kind === 'none') return {};
    if (c.kind === 'unchecked') { say('unchecked', tool, [], [], c.why); return {}; }
    const found = c.found, withhold = c.kind === 'withhold';
    if (event !== 'PostToolUse' || !canHide(agent.ccVersion)) {
      if (!withhold) { say('unhidden', tool, found, c.where); return {}; }
      return holdBack(tool, found, c.where, late);
    }
    // a replacement stands only while Claude Code still waits for it
    if (await late()) { if (withhold) say('mayHaveSeen', tool, found, c.where, 'time'); else say('unhidden', tool, found, c.where); return {}; }
    const answer = { hookSpecificOutput: { hookEventName: event, updatedToolOutput: c.output, additionalContext: secretText.agentKept({ found }) } };
    if (withhold) Object.assign(answer, { continue: false, stopReason: secretText.kept({ found, tool }) });
    // the test for the values, built here beside the check, so the result Claude Code passes on is read once (_onMessage)
    if (id) agent.replaced.set(id, { tool, found, where: c.where, holds: holdsAnyOf(valuesAndLines(found)) });
    say(withhold ? 'withheld' : 'hidden', tool, found, c.where);
    return answer;
  });
  return {
    PreToolUse: [{ matcher: ASK_MATCHER, hooks: [before] }],
    PostToolUse: [{ hooks: [after('PostToolUse')] }],
    PostToolUseFailure: [{ hooks: [after('PostToolUseFailure')] }],
  };
}

/**
 * A copy of a session (a fork) holds the original's conversation, and with it what the original read: the original's
 * mark (Sends, note 720) is the copy's from its start. Never throws.
 * @param {ClaudeAgent} agent  the copy, its own id just said
 */
function carryMark(agent) {
  try {
    const o = agent.opts || {}, check = o.toolCheck, from = o.fork && o.resume;
    if (!check || !check.dir || !from) return;
    const cfg = check.config(), label = cfg && cfg.enabled && outsideOf(check.dir, from);
    if (label) markOutside(check.dir, agent.sessionId, label);
  } catch (_) { /* unmarked, as a terminal's copy is */ }
}

/**
 * The settings a tab's Claude Code is given for its backend, or null for none. They are applied over ~/.claude/settings.json,
 * so they decide the backend whatever the machine pins there. With a key or a token in them, they're given as a file, never as
 * an argument (settingsFile). Gateway: the process's own gateway variables, its token too, with `baseUrl` (the relay, or the
 * gateway itself) as its address. Otherwise (subscription / API / Bedrock): clear a pinned gateway so
 * the tab is truly on the chosen backend, not the gateway the machine sets for every Claude Code. An Anthropic API key:
 * with nothing that would send its key elsewhere, pinned machine or not (apiKeySettings). `inherited` is the environment
 * the process inherits, this one's.
 */
function launchSettings(opts, baseUrl, inherited = process.env) {
  const base = backendSettings(opts, baseUrl, inherited);
  // the tab's skill pack (note 251): its plugins on or off, its deny and its hooks, beside the backend's settings
  // then the company's own hooks (note 820), after the pack's, so both run
  return mergeSettings(mergeSettings(base, opts.pluginSettings), opts.companySettings);
}

/**
 * `extra` laid over `base` as a shallow spread, except that `permissions` and `hooks` add to the base's own, never replace them:
 * in `permissions`, a key whose two values are lists is the two lists joined (base first), any other is extra's; in `hooks`, each
 * event's lists are joined, base first. Neither argument is changed; with no `extra`, `base` itself.
 */
function mergeSettings(base, extra) {
  if (!extra) return base;
  const out = { ...base, ...extra };
  const both = (a, b, join) => {
    const r = { ...a };
    for (const k of Object.keys(b)) r[k] = k in r ? join(r[k], b[k]) : b[k];
    return r;
  };
  if (base && base.permissions && extra.permissions) out.permissions = both(base.permissions, extra.permissions, (a, b) => (Array.isArray(a) && Array.isArray(b) ? [...a, ...b] : b));
  if (base && base.hooks && extra.hooks) out.hooks = both(base.hooks, extra.hooks, (a, b) => [...a, ...b]);
  return out;
}
function backendSettings(opts, baseUrl, inherited) {
  if (opts.gateway) return gatewaySettings(opts.env, baseUrl);
  const s = opts.signIn ? signInSettings(inherited)   // a sign-in: nothing outranks the login, a pinned gateway included
    : opts.apiKey ? apiKeySettings(!!opts.offGateway, inherited)
    : opts.offGateway ? offGatewaySettings(opts.offGateway.bedrock, inherited, opts.offGateway.aws)
    : opts.backend ? ownBackendSettings(opts.backend.bedrock, inherited, opts.backend.aws, opts.backend.names) : null;
  // what the process's environment has for its profile, a key as well as a blank, is in its settings too: the env block of
  // ~/.claude/settings.json, or of a folder's own settings, goes over the environment, and only these go over that. But
  // not its folder: Claude Code finds its settings by it
  if (s) for (const [k, v] of Object.entries(opts.env || {})) if (k !== 'CLAUDE_CONFIG_DIR') s.env[k] = v;
  return s;
}

/**
 * A tab's process's environment, from the options a ClaudeAgent is made with: the one it inherits (this one's), `env`
 * over it, without `unset`'s names. AGENTIC_WORKS_TOPIC_RULE names the tab's own topic rule file (`topicRule`,
 * skills/agentic-works-topic), never one this window inherited from a tab's terminal.
 */
function processEnv(opts, inherited = process.env) {
  const env = Object.assign({}, inherited, opts.env || {});
  for (const k of opts.unset || []) delete env[k];
  delete env.AGENTIC_WORKS_TOPIC_RULE;
  if (opts.topicRule) env.AGENTIC_WORKS_TOPIC_RULE = opts.topicRule;
  return env;
}

/** Whether this is root's window, for whom Claude Code starts no process for Bypass, unless its `env` says it is in a sandbox. */
function asRoot(env) {
  const sandbox = env.IS_SANDBOX === '1' || /^(1|true|yes|on)$/i.test(env.CLAUDE_CODE_BUBBLEWRAP);
  return !!process.getuid && process.getuid() === 0 && !sandbox;
}

/**
 * A headless `claude -p` beside a tab (its topic): the environment and settings the tab's process is given, from the
 * options a ClaudeAgent is made with. A gateway tab's run goes to `baseUrl`, the gateway's address, not through the relay,
 * which would count its answer as the tab's. `inherited` is the environment it inherits, this one's.
 * @returns {{ env: Record<string,string>, settings: object|null }}
 */
function headlessLaunch(opts, baseUrl, inherited = process.env) {
  const env = processEnv(opts, inherited);
  if (opts.gateway && baseUrl) env.ANTHROPIC_BASE_URL = baseUrl;
  return { env, settings: launchSettings(opts, opts.gateway ? baseUrl : undefined, inherited) };
}

/**
 * Claude Code's refusal to resume a session another account made, from an org with limited data retention (its code
 * `session_owner`): "This session belongs to another account, so nothing was sent. Send a message to choose which account
 * to use." It allows a copy (forkSession). It comes as the turn's answer and its failed result, or as an error.
 */
const OWNER_REFUSAL = /This session belongs to another account/;
function isOwnerRefusal(text) { return typeof text === 'string' && OWNER_REFUSAL.test(text); }
/**
 * Whether an agent's event is its org's refusal of another account's session: an error, when Claude Code's run ends on
 * it, or the turn's failed result, when it goes on.
 */
function ownerRefused(ev) { return (ev.kind === 'error' && isOwnerRefusal(ev.text)) || (ev.kind === 'result' && !ev.ok && isOwnerRefusal(ev.error)); }

module.exports = { ClaudeAgent, AsyncQueue, permissionResult, resolveGatewayTarget, personOnly, secretHooks, launchSettings, mergeSettings, headlessLaunch, processEnv, OWNER_REFUSAL, isOwnerRefusal, ownerRefused };
