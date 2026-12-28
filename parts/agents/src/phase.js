'use strict';
// The workflow phase a conversation is in, from the workflow skills it has called.
const PHASES = ['Design', 'Plan', 'Build', 'Finish'];
const PHASE_OF = {
  brainstorming: 'Design', 'resuming-design-work': 'Design',
  'writing-plans': 'Plan',
  'using-git-worktrees': 'Build', 'executing-plans': 'Build', 'subagent-driven-development': 'Build',
  'finishing-a-development-branch': 'Finish',
};

// Matched on the name after the last ':'; a bare name matches too.
function phaseOfSkill(name) {
  if (typeof name !== 'string') return null;
  const base = name.slice(name.lastIndexOf(':') + 1);
  return Object.prototype.hasOwnProperty.call(PHASE_OF, base) ? PHASE_OF[base] : null;
}

// The skill a message names by starting with /name or /plugin:name (first token only; /name/path is a path, not a command).
function skillOfSlash(text) {
  const m = typeof text === 'string' ? /^\/([^\s/]+)(?=\s|$)/.exec(text) : null;
  return m ? m[1] : null;
}

// A bare name, in full when exactly one command of Claude Code's list is named <plugin>:<name> (Claude Code runs that one); else as it is.
function resolveSkill(name, commands) {
  if (typeof name !== 'string' || !name || name.includes(':')) return name;
  const full = (commands || []).map((c) => c && c.name).filter((n) => typeof n === 'string' && n.length > name.length + 1 && n.endsWith(':' + name));
  return full.length === 1 ? full[0] : name;
}

// The last workflow skill in the main conversation: a Skill call once its result has come back ok, or a user slash command.
// In Build, the hints for its task count (taskProgress): `ledgers`, the SDD ledgers tool calls named, the newest first, and
// `args`, what the skill was given; each only when there is one.
function phaseFromEvents(events) { return phaseOf(phaseState(events)); }
/** The same in two steps, for a record read a part at a time: the state after `events`, going on from the state `before` them. */
function phaseState(events, before) {
  const calls = new Map();   // Skill calls waiting for their result, by tool_use id
  let found = (before && before.found) || null, ledgers = (before && before.ledgers) || [];
  for (const e of events || []) {
    if (!e) continue;
    let skill = null, args = null;
    if (e.kind === 'tool_use') { const l = ledgerOfInput(e.input); if (l) ledgers = withLedger(ledgers, l); }
    if (e.kind === 'tool_use' && e.name === 'Skill' && !e.sub) calls.set(e.id, e.input);
    else if (e.kind === 'tool_result' && calls.has(e.id)) { const i = calls.get(e.id); calls.delete(e.id); if (!e.isError && i) { skill = i.skill; args = i.args; } }
    else if (e.kind === 'user') { skill = skillOfSlash(e.text); if (skill) args = String(e.text).slice(skill.length + 1).trim(); }
    const phase = phaseOfSkill(skill);
    if (phase) found = Object.assign({ phase, skill }, typeof args === 'string' && args ? { args } : {});
  }
  return { found, ledgers };
}
function phaseOf({ found, ledgers }) { return found && found.phase === 'Build' && ledgers.length ? Object.assign({}, found, { ledgers }) : found; }

// ---- Build's task count (Sean, 2026-11-24): from subagent-driven-development's ledger, <repo>/.superpowers/sdd/<plan>/progress.md

// The last SDD ledger a tool call's input names (a command, a file path, a prompt), as written there; null if none. A plan
// folder with a pattern or a variable in it ('*', '$P', '{p,q}') names no one ledger. A relative one in a shell command is
// joined to the folder the command's cds took it to before it (Sean, 2026-12-19: a tab in ~/works lost its count when a
// call named a worktree's ledger after a cd), where that folder can be known.
const LEDGER_RE = /[^\s"'`()<>|;&=\\]*\.superpowers\/sdd\/[^\s"'`()<>|;&=\\/*?[\]{}$]+\/progress\.md/g;
const ABSOLUTE_RE = /^(?:\/|~(?:\/|$)|[A-Za-z]:[\\/])/;
// An input that does not hold '.superpowers/sdd/' is not searched: on a long unbroken run (100 KB of base64, say) the
// search took seconds of the extension host's time (review, 2026-12-20).
const SDD = '.superpowers/sdd/';
function ledgerOfInput(input) {
  const command = input && typeof input === 'object' && typeof input.command === 'string' ? input.command : null;
  let last = null;
  if (command && command.includes(SDD)) for (const m of command.matchAll(LEDGER_RE)) last = m;
  if (last) {
    const dir = ABSOLUTE_RE.test(last[0]) ? undefined : cdBefore(command, last.index);
    return typeof dir === 'string' ? require('path').posix.join(dir, last[0]) : last[0];
  }
  let s; try { s = typeof input === 'string' ? input : JSON.stringify(input); } catch (_) { return null; }
  const all = typeof s === 'string' && s.includes(SDD) ? s.match(LEDGER_RE) : null;
  return all ? all[all.length - 1] : null;
}
// The folder a command's cds before `at` took it to, as written ('~' for home); undefined when none did (the tab's folder),
// null when one went where it cannot be known: back or with an option (`cd -`, `cd -P x`), or to a variable, a
// substitution or a pattern.
const CD_RE = /(?:^|&&|\|\||[;|(\n{])\s*cd(?=\s|$|[;&|)<>])/g;
function cdBefore(command, at) {
  const head = command.slice(0, at);
  let dir;
  for (const m of head.matchAll(CD_RE)) {
    const to = cdArg(head, m.index + m[0].length);
    if (to === null || /^-|[$`*?]/.test(to)) dir = null;
    else if (ABSOLUTE_RE.test(to)) dir = to;
    else if (dir !== null) dir = dir === undefined ? to : require('path').posix.join(dir, to);
  }
  return dir;
}
// The word after a cd, from `i`, its quotes taken off: '~' when there is none (a bare cd goes home); null when it cannot
// be read (a quote left open, nothing there) or is a substitution, `$(…)`, unquoted too.
function cdArg(s, i) {
  while (s[i] === ' ' || s[i] === '\t') i++;
  if (i >= s.length || /[\n;&|)<>]/.test(s[i])) return '~';
  let word = '';
  while (i < s.length && !/[\s;&|()<>]/.test(s[i])) {
    if (s[i] === '"' || s[i] === "'") { const j = s.indexOf(s[i], i + 1); if (j < 0) return null; word += s.slice(i + 1, j); i = j + 1; }
    else if (s[i] === '$' && s[i + 1] === '(') return null;
    else word += s[i++];
  }
  return word || null;
}
// The ledgers named so far, with `l` the newest: each once, at most LEDGERS of them.
const LEDGERS = 8;
function withLedger(ledgers, l) { return [l, ...(Array.isArray(ledgers) ? ledgers : []).filter((x) => x !== l)].slice(0, LEDGERS); }
function ledgerFromEvents(events) {
  let ledger = null;
  for (const e of events || []) if (e && e.kind === 'tool_use') { const l = ledgerOfInput(e.input); if (l) ledger = l; }
  return ledger;
}

// A ledger's text: the plan its first line names ('# SDD ledger — plan: <path>', else null), and how many distinct tasks are complete.
// A finished task is 'Task <N>: complete', and the skill shows that line as an item of a list: sessions write it plain, as
// '- Task <N>: complete', and now and then in bold, whose marks are taken off first (Sean, 2026-12-28).
const DONE_RE = /^(?:\s*[-*+]\s+)?Task (\d+): complete/;
function parseLedger(text) {
  const lines = String(text || '').split(/\r?\n/);
  const head = /^# SDD ledger\s*[—–-]+\s*plan:\s*(.+?)\s*$/.exec(lines[0] || '');
  const done = new Set();
  for (const l of lines) { const m = DONE_RE.exec(l.replace(/\*\*/g, '')); if (m) done.add(Number(m[1])); }
  return { plan: head ? head[1] : null, done: done.size };
}

// How many tasks a plan has: its '### Task <N>:' headings.
function planTasks(text) { return (String(text || '').match(/^### Task \d+:/gm) || []).length; }

// The plan file a skill's args name: the first token ending .md.
function planOfArgs(args) {
  const m = typeof args === 'string' ? /(?:^|\s)["']?([^\s"']+\.md)\b/.exec(args) : null;
  return m ? m[1] : null;
}

/**
 * Build's progress, { done, total }, from the phase's hints. The ledger counted is the first that can be read of: the ones
 * `ledgers` names for the newest one's plan (its .superpowers/sdd/<plan> folder), the newest first; then, when the plan in
 * its args has that name, the one at <git root of that plan>/.superpowers/sdd/<plan's name>/progress.md. Never another
 * plan's (Sean, 2026-12-19). Relative paths are the tab's folder's. Null when there is no ledger, no plan, a plan with no
 * tasks, or anything cannot be read.
 */
async function taskProgress(hint, { cwd, fs = require('fs') } = {}) {
  const path = require('path');
  if (!hint || hint.phase !== 'Build') return null;
  const base = cwd || process.cwd();
  const resolve = (p) => path.resolve(base, p.replace(/^~(?=\/|$)/, require('os').homedir()));
  try {
    const named = (Array.isArray(hint.ledgers) ? hint.ledgers : []).filter((l) => typeof l === 'string' && planOfLedger(l));
    const argPlan = planOfArgs(hint.args) ? resolve(planOfArgs(hint.args)) : null;
    const name = named.length ? planOfLedger(named[0]) : argPlan ? path.basename(argPlan, '.md') : null;
    if (!name) return null;
    const tries = named.filter((l) => planOfLedger(l) === name).map(resolve);
    if (argPlan && path.basename(argPlan, '.md') === name) {
      const root = await gitRoot(fs, path.dirname(argPlan));
      if (root) tries.push(path.join(root, '.superpowers', 'sdd', name, 'progress.md'));
    }
    let ledger = null, text = null;
    for (const t of tries) { try { text = await fs.promises.readFile(t, 'utf8'); ledger = t; break; } catch (_) { /* the next */ } }
    if (!ledger) return null;
    const parsed = parseLedger(text);
    const root = ledger.slice(0, ledger.lastIndexOf(path.sep + '.superpowers' + path.sep + 'sdd' + path.sep));
    const plan = parsed.plan ? path.resolve(root, parsed.plan) : argPlan;
    if (!plan) return null;
    const total = planTasks(await fs.promises.readFile(plan, 'utf8'));
    return total ? { done: Math.min(parsed.done, total), total } : null;
  } catch (_) { return null; }
}
// The plan a ledger's path is for: <plan> in .../.superpowers/sdd/<plan>/progress.md.
function planOfLedger(l) { const m = /\.superpowers\/sdd\/([^/]+)\/progress\.md$/.exec(l); return m ? m[1] : null; }
// The nearest folder at or above `dir` with a .git (a worktree's is a file); null if none.
async function gitRoot(fs, dir) {
  const path = require('path');
  for (let d = dir; ; d = path.dirname(d)) { if (await exists(fs, path.join(d, '.git'))) return d; if (path.dirname(d) === d) return null; }
}
async function exists(fs, p) { try { await fs.promises.stat(p); return true; } catch (_) { return false; } }

// The skill a shell command opens, as Codex opens one, reading its SKILL.md (note 251, Codex): the last such file a read
// (cat, head, tail, less, more, bat, nl, sed -n) names, inside Codex's `bash -lc "..."` too. `<plugin>:<skill>` from a
// plugin cache (.../plugins/cache/<marketplace>/<plugin>/<version>/skills/<skill>/SKILL.md); the bare name from Codex's
// own skill folders (~/.codex/skills, ~/.agents/skills, $CODEX_HOME/skills, or `homes`' skills). Null otherwise: a
// repository's own skills/, and a command that edits, greps or diffs one, open no skill.
const SKILL_READ_RE = /^(?:cat|head|tail|less|more|bat|nl|sed\s+-n)(?=\s)/;
function skillOfCommand(command, { homes = [] } = {}) {
  if (typeof command !== 'string') return null;
  const wrapped = /^\s*(?:\S*\/)?(?:ba|z)?sh\s+-l?c\s+(["'])([\s\S]*)\1\s*$/.exec(command);
  let last = null;
  for (const part of (wrapped ? wrapped[2] : command).split(/&&|\|\||[;|\n]/)) {
    const words = part.trim();
    if (!SKILL_READ_RE.test(words)) continue;
    for (const w of words.split(/\s+/).slice(1)) { const skill = skillOfFile(w.replace(/^["']+|["']+$/g, ''), homes); if (skill) last = skill; }
  }
  return last;
}
function skillOfFile(file, homes) {
  const plugin = /\/plugins\/cache\/[^/]+\/([^/]+)\/[^/]+\/skills\/([^/]+)\/SKILL\.md$/.exec(file);
  if (plugin) return plugin[1] + ':' + plugin[2];
  const own = /^(.*)\/skills\/([^/]+)\/SKILL\.md$/.exec(file);
  if (!own) return null;
  const root = own[1];
  const codexs = /^(?:~|\$HOME|\$\{HOME\}|\/.*)\/\.(?:codex|agents)$/.test(root) || /^\$\{?CODEX_HOME\}?$/.test(root) || homes.includes(root);
  return codexs ? own[2] : null;
}

// The plugin a skill's name gives, the part before its last ':' (pstack:poteto-mode is pstack's); null for a bare name.
function pluginOfSkill(name) {
  const cut = typeof name === 'string' ? name.lastIndexOf(':') : -1;
  return cut > 0 ? name.slice(0, cut) : null;
}

module.exports = { PHASES, phaseOfSkill, skillOfSlash, resolveSkill, phaseFromEvents, phaseState, phaseOf, skillOfCommand, pluginOfSkill, ledgerOfInput, ledgerFromEvents, withLedger, parseLedger, planTasks, planOfArgs, taskProgress };
