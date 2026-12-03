'use strict';
// The program Claude Code runs as a command hook on each tool call made outside the extension's tabs (note 112). It
// reads the hook's JSON on stdin and prints an answer. Inside a tab the tab's own hooks do the work, so it steps aside.
// It requires only ./toolSecrets and node's own modules: it is copied alone, next to the two files it needs.
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');
// A copy cut short, or mixed with another build's files, may lack ./toolSecrets or what this program needs of it. It
// then can't run: everything passes, and an output is said not checked, in words of the program's own (main, below).
let T = null;
try { T = require('./toolSecrets'); } catch { /* it can't run */ }
const COULD_NOT_RUN = "Agentic Works' secret check could not run, so this output was not checked.";

const { text } = T || {};
const WEEK_MS = 7 * 24 * 3600 * 1000;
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

function remember(dir, session, id) {
  const file = idFile(dir, session);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.appendFileSync(file, oneLine(id) + '\n');
  try {
    for (const name of fs.readdirSync(path.dirname(file))) {
      const p = path.join(path.dirname(file), name);
      try { if (Date.now() - fs.statSync(p).mtimeMs > WEEK_MS) fs.unlinkSync(p); } catch { /* ignored */ }
    }
  } catch { /* ignored */ }
}

function post(input, cfg, event) {
  const tool = input.tool_name, failure = event === 'PostToolUseFailure';
  // a failed call's error is checked as an output is: not that of a write (its error repeats the agent's own input), not
  // past the size, each value once
  const c = T.checkOutput(tool, failure ? (typeof input.error === 'string' ? input.error : '') : input.tool_response, cfg);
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
 * The answer for one hook call, or null for nothing to say.
 * @param {object} input  the hook's JSON
 * @param {{ dir: string, env?: object, ppid?: number, parentOf?: (pid: number) => number|null }} o
 * @returns {object|null}
 */
function respond(input, o) {
  try {
    const env = o.env || {};
    if (env.PERCH_SECRET_CHECK_HOST && (o.parentOf || parentOf)(o.ppid) === Number(env.PERCH_SECRET_CHECK_HOST)) return null;
    const check = readCheck(o.dir);
    if (check && check.extension && !fs.existsSync(check.extension)) return null;
    const cfg = configFor(check, input.cwd, o.dir);
    if (!cfg.enabled) return null;
    const event = input.hook_event_name;
    if (event === 'PreToolUse') {
      const a = T.askFor(input.tool_name, input.tool_input, cfg);
      if (!a) return null;
      // A registry that can't be written must not lose the ask: the call's output is then checked, the safe direction.
      if (a.decision === 'ask' && typeof input.tool_use_id === 'string' && input.tool_use_id && !SKIPS_ASKS.has(input.permission_mode)) {
        try { remember(o.dir, input.session_id, input.tool_use_id); } catch { /* the ask still goes out */ }
      }
      return { hookSpecificOutput: { hookEventName: event, permissionDecision: a.decision, permissionDecisionReason: a.reason } };
    }
    if (event !== 'PostToolUse' && event !== 'PostToolUseFailure') return null;
    if (wasAsked(o.dir, input.session_id, input.tool_use_id)) return null;
    return post(input, cfg, event);
  } catch {
    // input may be a getter that throws, as the one that made the check fail
    let tool; try { tool = input.tool_name; } catch { /* unreadable */ }
    return { systemMessage: text.unchecked({ tool, why: 'error' }) };
  }
}

module.exports = { respond, configFor, versionOf };

// Claude Code gets exit 0 and nothing on stderr whatever happens: when the check can't run, everything passes, and for an
// output (PostToolUse, PostToolUseFailure) it says the output was not checked.
if (require.main === module) {
  try {
    let raw = '';
    process.stdout.on('error', () => { /* Claude Code stopped reading */ });
    process.stdin.setEncoding('utf8');
    process.stdin.on('data', (d) => { raw += d; });
    process.stdin.on('error', () => process.exit(0));
    process.stdin.on('end', () => {
      let input = null, out = '';
      try { input = JSON.parse(raw); } catch { /* nothing to answer */ }
      try {
        if (!T) throw new Error('./toolSecrets could not be loaded');
        if (input !== null && typeof input === 'object') {
          const answer = respond(input, { dir: process.env.PERCH_SECRET_CHECK_DIR || __dirname, env: process.env, ppid: process.ppid });
          if (answer !== null) out = JSON.stringify(answer);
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
