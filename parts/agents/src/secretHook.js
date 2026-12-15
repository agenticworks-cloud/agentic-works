'use strict';
// The program Claude Code runs as a command hook on each tool call made outside the extension's tabs (note 112). It
// reads the hook's JSON on stdin and prints an answer. Inside a tab the tab's own hooks do the work, so it steps aside;
// they keep a session's mark (Sends) in the same files, through markOutside and outsideOf.
// It requires ./toolSecrets and node's own modules, and ./secretWindows and ./mcpFiltered when they load: it is copied
// alone, next to the files it needs (secretHookInstall.js's FILES).
const crypto = require('crypto');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFileSync } = require('child_process');
// A copy cut short, or mixed with another build's files, may lack ./toolSecrets or what this program needs of it. It
// then can't run: everything passes, and an output is said not checked, in words of the program's own (main, below).
let T = null;
try { T = require('./toolSecrets'); } catch { /* it can't run */ }
// the look for held values (note 123): a missing or broken module leaves no look
let W = null;
try { W = require('./secretWindows'); } catch { /* no look */ }
// aw-mcp-filter in front of an MCP server (note 124): its answers are the filter's to hide. A missing or broken module
// leaves every server's answers to the check, as before
let F = null;
try { F = require('./mcpFiltered'); } catch { /* every server checked */ }
const COULD_NOT_RUN = "Agentic Works' secret check could not run, so this output was not checked.";

const { text } = T || {};
const WEEK_MS = 7 * 24 * 3600 * 1000, MONTH_MS = 30 * 24 * 3600 * 1000;
const TAIL_BYTES = 256 * 1024, HEAD_BYTES = 64 * 1024;
const DEFAULTS = () => ({ enabled: true, ignore: [], commands: [], allowed: [] });
// Permission modes in which Claude Code may settle an ask with nobody's yes: bypassPermissions allows it, auto mode's
// classifier may, dontAsk refuses it, and plan may be auto mode's still (the input says plan while auto mode's classifier
// settles asks). An ask made in one of them is not remembered, so the call's output, if it runs, is checked.
const SKIPS_ASKS = new Set(['bypassPermissions', 'auto', 'dontAsk', 'plan']);

/** The pid's parent: /proc/<pid>/stat, else `ps`, else null. The command name may hold spaces and `)`: split after the last one. */
function parentOf(pid) {
  try {
    const stat = fs.readFileSync(`/proc/${pid}/stat`, 'utf8');
    const ppid = Number(stat.slice(stat.lastIndexOf(')') + 1).trim().split(/\s+/)[1]);
    if (Number.isInteger(ppid)) return ppid;
  } catch { /* try ps */ }
  try {
    const ppid = Number(execFileSync('ps', ['-o', 'ppid=', '-p', String(pid)], { encoding: 'utf8', timeout: 2000, stdio: ['ignore', 'pipe', 'ignore'] }).trim());
    if (Number.isInteger(ppid)) return ppid;
  } catch { /* unknown */ }
  return null;
}

function readCheck(dir) {
  try {
    const v = JSON.parse(fs.readFileSync(path.join(dir, 'check.json'), 'utf8'));
    return v && typeof v === 'object' && !Array.isArray(v) ? v : null;
  } catch { return null; }
}

const list = (v) => (Array.isArray(v) ? v : []);
const isObject = (v) => !!v && typeof v === 'object' && !Array.isArray(v);

/**
 * The innermost folder holding `cwd` that has a file of its own: from `cwd` itself up to the root, the first
 * folders/<SHA-256 of the folder's path>.json whose `path` is that folder. Null when none.
 */
function ownFolder(dir, cwd) {
  if (typeof dir !== 'string' || typeof cwd !== 'string' || !path.isAbsolute(cwd)) return null;
  for (let p = path.resolve(cwd); ;) {
    try {
      const f = JSON.parse(fs.readFileSync(path.join(dir, 'folders', crypto.createHash('sha256').update(p).digest('hex') + '.json'), 'utf8'));
      if (isObject(f) && f.path === p) return f;
    } catch { /* none, or not a folder's file */ }
    const up = path.dirname(p);
    if (up === p) return null;
    p = up;
  }
}

/**
 * The settings for a call in `cwd`: check.json's, the user's level, with each key the innermost folder's own file has
 * (ownFolder) in its place. `allowed` is always check.json's. No check.json: on, no exceptions.
 * @param {object|null} check  the parsed check.json
 * @param {string} cwd
 * @param {string} [dir]  where check.json and folders/ are
 * @returns {{ enabled: boolean, ignore: string[], commands: string[], allowed: string[] }}
 */
function configFor(check, cwd, dir) {
  const top = isObject(check) ? check : DEFAULTS(), own = ownFolder(dir, cwd);
  const pick = (key) => (own && Object.prototype.hasOwnProperty.call(own, key) ? own[key] : top[key]);
  return { enabled: pick('enabled') !== false, ignore: list(pick('ignore')), commands: list(pick('commands')), allowed: list(top.allowed) };
}

/**
 * The Claude Code version a transcript names: the last `"version":"x.y.z"` in its final 256 KB, else in its first 64 KB.
 * @param {string} transcriptPath
 * @returns {string|undefined}
 */
function versionOf(transcriptPath) {
  if (typeof transcriptPath !== 'string' || !transcriptPath) return undefined;
  let fd;
  try {
    fd = fs.openSync(transcriptPath, 'r');
    const size = fs.fstatSync(fd).size;
    const read = (start, len) => {
      const buf = Buffer.alloc(Math.min(len, size - start));
      fs.readSync(fd, buf, 0, buf.length, start);
      return buf.toString('utf8');
    };
    const last = (s) => { let v; for (const m of s.matchAll(/"version"\s*:\s*"(\d+\.\d+\.\d+[^"]*)"/g)) v = m[1]; return v; };
    return last(read(Math.max(0, size - TAIL_BYTES), TAIL_BYTES)) || last(read(0, HEAD_BYTES));
  } catch { return undefined; } finally { if (fd !== undefined) try { fs.closeSync(fd); } catch { /* closed */ } }
}

const idFile = (dir, session) => path.join(dir, 'asked', (String(session || '').replace(/[^A-Za-z0-9-]/g, '') || 'none') + '.txt');
const oneLine = (s) => String(s).replace(/[\r\n]/g, '');

function wasAsked(dir, session, id) {
  if (typeof id !== 'string' || !id) return false;
  try { return fs.readFileSync(idFile(dir, session), 'utf8').split('\n').includes(oneLine(id)); } catch { return false; }
}

/** Remove the files in `folder` not written for `ms`. */
function removeOld(folder, ms) {
  try {
    for (const name of fs.readdirSync(folder)) {
      const p = path.join(folder, name);
      try { if (Date.now() - fs.statSync(p).mtimeMs > ms) fs.unlinkSync(p); } catch { /* ignored */ }
    }
  } catch { /* ignored */ }
}

function remember(dir, session, id) {
  const file = idFile(dir, session);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.appendFileSync(file, oneLine(id) + '\n');
  removeOld(path.dirname(file), WEEK_MS);
}

// A session that has read someone else's text (Sends): read/<its id, reduced as asked/'s is>.txt. None for no id.
const markFile = (dir, session) => {
  const id = String(session || '').replace(/[^A-Za-z0-9-]/g, '');
  return id ? path.join(dir, 'read', id + '.txt') : null;
};

/**
 * Mark a session as having got text from outside (Sends, note 112): read/<session>.txt, mode 600, holding where it
 * first came from. A later mark keeps that and renews the file's time; marks not renewed for 30 days are removed when a
 * new one is written. A session with no id is never marked. Throws when the file can't be written.
 * @param {string} dir  the program's folder
 * @param {string} session
 * @param {string} label  where the text came from (toolSecrets' outsideSource)
 */
function markOutside(dir, session, label) {
  const file = markFile(dir, session);
  if (!file) return;
  const now = new Date();
  try { fs.utimesSync(file, now, now); return; } catch { /* not marked yet */ }
  fs.mkdirSync(path.dirname(file), { recursive: true, mode: 0o700 });
  try { fs.writeFileSync(file, oneLine(label) + '\n', { mode: 0o600, flag: 'wx' }); } catch (e) { if (e && e.code === 'EEXIST') return; throw e; }
  removeOld(path.dirname(file), MONTH_MS);
}

/**
 * Where a session first got text from outside, or null when it hasn't, has no id, or its mark can't be read. A mark
 * with nothing in it still counts. Finding one renews its time, as a mark does: a session that only sends keeps it.
 * @param {string} dir
 * @param {string} session
 * @returns {string|null}
 */
function outsideOf(dir, session) {
  const file = markFile(dir, session);
  if (!file) return null;
  let first;
  try { first = fs.readFileSync(file, 'utf8').split('\n')[0] || 'source not recorded'; } catch { return null; }
  try { const now = new Date(); fs.utimesSync(file, now, now); } catch { /* the mark still counts */ }
  return first;
}

/** What the check looks at: a failed call's error, else the tool's response. */
const outputOf = (input, event) => (event === 'PostToolUseFailure' ? (typeof input.error === 'string' ? input.error : '') : input.tool_response);

function post(input, cfg, event, held) {
  const tool = input.tool_name, failure = event === 'PostToolUseFailure';
  // a failed call's error is checked as an output is: not that of a write (its error repeats the agent's own input), not
  // past the size, each value once
  const c = T.checkOutput(tool, outputOf(input, event), cfg, held || []);
  if (c.kind === 'none') return null;
  if (c.kind === 'unchecked') return { systemMessage: text.unchecked({ tool, why: c.why }) };
  const found = c.found;
  if (failure) {
    // an error can't be replaced: a named value has been seen, and random-looking strings passed
    if (c.kind === 'hide') return { systemMessage: text.unhidden({ found, tool }) };
    return { systemMessage: text.seen({ found, tool }), hookSpecificOutput: { hookEventName: event, additionalContext: text.agentSeen({ found }) } };
  }
  // a version not read (no session file) counts as one too old: a replacement an older Claude Code can't take is lost
  const version = versionOf(input.transcript_path), hide = T.canHide(version);
  if (c.kind === 'withhold') {
    if (!hide) return { systemMessage: text.mayHaveSeen({ found, tool, why: version === undefined ? 'unknown' : 'version' }), hookSpecificOutput: { hookEventName: event, additionalContext: text.agentSeen({ found }) } };
    const kept = text.kept({ found, tool });
    return { continue: false, stopReason: kept, systemMessage: kept, hookSpecificOutput: { hookEventName: event, updatedToolOutput: c.output, additionalContext: text.agentKept({ found }) } };
  }
  if (!hide) return { systemMessage: text.unhidden({ found, tool }) };
  return { systemMessage: text.hidden({ found, tool }), hookSpecificOutput: { hookEventName: event, updatedToolOutput: c.output, additionalContext: text.agentKept({ found }) } };
}

/**
 * Whether the config files let a server's answers be aw-mcp-filter's (note 124; mcpFiltered's filteredServer): the
 * config of the Claude Code that made the call, as its environment says, for the call's cwd and the project's folder
 * Claude Code gives a hook (CLAUDE_PROJECT_DIR: the cwd moves with the agent's cd, and the servers were loaded for the
 * project). In `o.home`, with `o.managedDir` (the tests'; else this program's own home, and the system's managed
 * settings folder).
 */
function filesAllow(server, input, o) {
  const env = o.env || {};
  const folders = [input.cwd];
  if (typeof env.CLAUDE_PROJECT_DIR === 'string' && env.CLAUDE_PROJECT_DIR) folders.push(env.CLAUDE_PROJECT_DIR);
  return F.filteredServer(server, { cwd: folders, env, home: o.home, managedDir: o.managedDir });
}

/**
 * The check's settings for this call, or null when there is nothing to do: a tab's own call (it steps aside), the
 * extension gone, or the check off for the call's folder. `respond`, `heldFor` and `filteringFor` all ask this. With
 * them, `filtered`: whether a server's answers are aw-mcp-filter's to hide (note 124), only for the server a live
 * filter of the session, started by the hook's own Claude Code, is proven in front of (`o.filtering`, filteringFor's),
 * and only when the files allow it.
 */
function gate(input, o) {
  const env = o.env || {};
  if (env.PERCH_SECRET_CHECK_HOST && (o.parentOf || parentOf)(o.ppid) === Number(env.PERCH_SECRET_CHECK_HOST)) return null;
  const check = readCheck(o.dir);
  if (check && check.extension && !fs.existsSync(check.extension)) return null;
  const cfg = configFor(check, input.cwd, o.dir);
  if (!cfg.enabled) return null;
  if (F) cfg.filtered = (server) => o.filtering === server && filesAllow(server, input, o);
  return cfg;
}

/**
 * The answer for one hook call, or null for nothing to say.
 * @param {object} input  the hook's JSON
 * @param {{ dir: string, env?: object, home?: string, managedDir?: string, ppid?: number,
 *   parentOf?: (pid: number) => number|null, filtering?: string|null, held?: object[] }} o  ppid: the program's
 *   parent, the Claude Code that runs the hook; filtering: the server a live filter is proven in front of for the
 *   call's session and that Claude Code (filteringFor); held: the hits of heldFor
 * @returns {object|null}
 */
function respond(input, o) {
  try {
    const env = o.env || {};
    const cfg = 'gated' in o ? o.gated : gate(input, o);
    if (!cfg) return null;
    const event = input.hook_event_name;
    if (event === 'PreToolUse') {
      // an MCP change asks after someone else's text (Sends): whether the session read some is looked up for one only
      const a = T.askFor(input.tool_name, input.tool_input, cfg, { outside: () => outsideOf(o.dir, input.session_id) });
      if (!a) return null;
      // A registry that can't be written must not lose the ask: the call's output is then checked, the safe direction.
      // A send's ask is not remembered: the yes is for what goes out, and its answer is checked as any output is.
      if (a.decision === 'ask' && !a.send && typeof input.tool_use_id === 'string' && input.tool_use_id && !SKIPS_ASKS.has(input.permission_mode)) {
        try { remember(o.dir, input.session_id, input.tool_use_id); } catch { /* the ask still goes out */ }
      }
      return { hookSpecificOutput: { hookEventName: event, permissionDecision: a.decision, permissionDecisionReason: a.reason } };
    }
    if (event !== 'PostToolUse' && event !== 'PostToolUseFailure') return null;
    // someone else's text came in (Sends): the session is marked, whatever the check below finds. A call that failed
    // brought none. A mark that can't be written loses the ask, never the check
    if (event === 'PostToolUse') {
      try {
        const label = T.outsideSource(input.tool_name, input.tool_input, { home: env.HOME || os.homedir(), cwd: input.cwd });
        if (label) markOutside(o.dir, input.session_id, label);
      } catch { /* not marked */ }
    }
    if (wasAsked(o.dir, input.session_id, input.tool_use_id)) return null;
    return post(input, cfg, event, Array.isArray(o.held) ? o.held : []);
  } catch {
    // input may be a getter that throws, as the one that made the check fail
    let tool; try { tool = input.tool_name; } catch { /* unreadable */ }
    return { systemMessage: text.unchecked({ tool, why: 'error' }) };
  }
}

/**
 * The held values found in this call's output, for `respond` (`o.held`): none unless an output, not one stepped aside
 * for, not one asked, with the check on for its folder.
 * @returns {Promise<Array<{ index: number, start: number, end: number, rule: string, handle: string }>>}
 */
async function heldFor(input, o) {
  try {
    if (!T || !W || !input || typeof input !== 'object') return [];
    const event = input.hook_event_name, env = o.env || {};
    if (event !== 'PostToolUse' && event !== 'PostToolUseFailure') return [];
    const cfg = 'gated' in o ? o.gated : gate(input, o);
    if (!cfg) return [];
    if (wasAsked(o.dir, input.session_id, input.tool_use_id)) return [];
    const strings = T.outputStrings(input.tool_name, outputOf(input, event), cfg);
    if (!strings) return [];
    const hits = await W.lookForHeld(strings, { dir: W.socketDir({ env }) });
    return Array.isArray(hits) ? hits : [];
  } catch { return []; }
}

/**
 * The server this call's output came from, when aw-mcp-filter is proven in front of it for the call's session by the
 * hook's own Claude Code (note 124; Ruling 41's fix), for `respond` and `heldFor` (`o.filtering`): the files allow it,
 * and a window holds a live filter of that name that hid an answer for the hook's session_id and was started by this
 * program's parent, `o.ppid`, the Claude Code that runs the hook (every window asked, as heldFor does). Null
 * otherwise: not an output, the check off or stepped aside, a tool whose server can't be told, no session id, no
 * parent known (no window is asked then), no window, or none that says so.
 * @returns {Promise<string|null>}
 */
async function filteringFor(input, o) {
  try {
    if (!T || !W || !F || !input || typeof input !== 'object') return null;
    const event = input.hook_event_name, env = o.env || {};
    if (event !== 'PostToolUse' && event !== 'PostToolUseFailure') return null;
    const cfg = 'gated' in o ? o.gated : gate(input, o);
    if (!cfg) return null;
    const server = T.filterServerOf(input.tool_name), session = input.session_id, agent = o.ppid;
    if (server === null || typeof session !== 'string' || !session || !Number.isInteger(agent) || agent <= 0) return null;
    if (!filesAllow(server, input, o)) return null;
    return (await W.filterRunning(server, session, { agent }, { dir: W.socketDir({ env }) })) === true ? server : null;
  } catch { return null; }
}

/**
 * The answer for one hook call, as the program gives it: the settings read once, then whether a filter that the hook's
 * own Claude Code (its parent, `o.ppid`) started is proven in front of the call's server, then the look for held
 * values, then `respond`.
 * @returns {Promise<object|null>}
 */
async function answer(input, o) {
  try { o.gated = gate(input, o); } catch { /* respond meets it, and says so */ }   // once, for all
  o.filtering = await filteringFor(input, o);
  o.held = await heldFor(input, o).catch(() => []);
  return respond(input, o);
}

module.exports = { respond, heldFor, filteringFor, answer, configFor, versionOf, markOutside, outsideOf };

// Claude Code gets exit 0 and nothing on stderr whatever happens: when the check can't run, everything passes, and for an
// output (PostToolUse, PostToolUseFailure) it says the output was not checked.
if (require.main === module) {
  try {
    let raw = '';
    process.stdout.on('error', () => { /* Claude Code stopped reading */ });
    process.stdin.setEncoding('utf8');
    process.stdin.on('data', (d) => { raw += d; });
    process.stdin.on('error', () => process.exit(0));
    process.stdin.on('end', async () => {
      let input = null, out = '';
      try { input = JSON.parse(raw); } catch { /* nothing to answer */ }
      try {
        if (!T) throw new Error('./toolSecrets could not be loaded');
        if (input !== null && typeof input === 'object') {
          // PERCH_CLAUDE_MANAGED_DIR: the managed settings folder the tests give, never the system's
          const o = { dir: process.env.PERCH_SECRET_CHECK_DIR || __dirname, env: process.env, ppid: process.ppid,
            managedDir: process.env.PERCH_CLAUDE_MANAGED_DIR || undefined };
          const said = await answer(input, o);
          if (said !== null) out = JSON.stringify(said);
        }
      } catch {
        const event = input !== null && typeof input === 'object' ? input.hook_event_name : undefined;
        if (event === 'PostToolUse' || event === 'PostToolUseFailure') out = JSON.stringify({ systemMessage: COULD_NOT_RUN });
      }
      try { if (out) process.stdout.write(out); } catch { /* nothing more to do */ }
      process.exitCode = 0;
    });
  } catch { process.exitCode = 0; }
}
