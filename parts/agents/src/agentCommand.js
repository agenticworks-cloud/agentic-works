'use strict';
// The agent's command: aw-secret may ask the user only when the command the agent itself wrote names the handle.
// Going up from aw-secret's process, the first process whose parent is the agent's is the shell the agent started;
// its command line holds that command (a script the agent ran is further down). Agents are known by name only.
const nodeFs = require('fs');
const nodeChild = require('child_process');
const path = require('path');

const MAX_COMMAND = 2000;

/**
 * One process as { pid, ppid, pgid, start, exe, argv }, or null when it is gone or the platform is not supported. pgid:
 * its process group.
 */
function readProc(pid, { platform = process.platform, fs = nodeFs, execFileSync = nodeChild.execFileSync } = {}) {
  try {
    if (platform === 'linux') {
      const stat = String(fs.readFileSync(`/proc/${pid}/stat`, 'utf8'));
      const f = stat.slice(stat.lastIndexOf(')') + 1).trim().split(' ');   // f[0] is field 3, so field n is f[n - 3]
      const ppid = Number(f[1]), pgid = Number(f[2]), start = f[19];
      if (!Number.isInteger(ppid) || !start) return null;
      const argv = String(fs.readFileSync(`/proc/${pid}/cmdline`, 'utf8')).split('\0');
      if (argv[argv.length - 1] === '') argv.pop();
      let exe = '';
      try { exe = String(fs.readlinkSync(`/proc/${pid}/exe`)); } catch { /* not ours to read */ }
      return { pid, ppid, pgid, start, exe, argv };
    }
    if (platform === 'darwin') {
      const ps = (what) => String(execFileSync('ps', ['-o', what, '-p', String(pid)], { encoding: 'utf8', timeout: 2000 })).trim();
      const m = /^(\d+)\s+(\d+)\s+(.+)$/.exec(ps('ppid=,pgid=,lstart='));
      if (!m) return null;
      return { pid, ppid: Number(m[1]), pgid: Number(m[2]), start: m[3].trim(), exe: ps('comm='), argv: [ps('args=')] };
    }
  } catch { /* gone, or ps failed */ }
  return null;
}

/**
 * The start of each of `pids` that runs, as readProc gives it: a Map from pid to start, a pid that has gone (or isn't
 * read) left out. On Linux each one's /proc; on macOS one `ps` for them all, which lists those that run and exits 1
 * when one has gone.
 */
function readStarts(pids, { platform = process.platform, fs = nodeFs, execFileSync = nodeChild.execFileSync } = {}) {
  const out = new Map();
  const list = [...new Set(pids)].filter((p) => Number.isInteger(p) && p > 0);
  if (!list.length) return out;
  if (platform === 'darwin') {
    let rows = '';
    try { rows = String(execFileSync('ps', ['-o', 'pid=,lstart=', '-p', list.join(',')], { encoding: 'utf8', timeout: 2000 })); } catch (e) {
      rows = e && e.stdout ? String(e.stdout) : '';
    }
    for (const row of rows.split('\n')) {
      const m = /^\s*(\d+)\s+(.+?)\s*$/.exec(row);
      if (m && list.includes(Number(m[1]))) out.set(Number(m[1]), m[2]);
    }
    return out;
  }
  for (const pid of list) {
    const p = readProc(pid, { platform, fs, execFileSync });
    if (p) out.set(pid, p.start);
  }
  return out;
}

const base = (s) => path.basename(String(s || ''));

/** The names a process goes by: its exe's basename and its first word's. A record from ps holds the whole line in one element. */
function procNames(proc) {
  const argv = proc.argv || [];
  return [base(proc.exe), base(argv.length === 1 ? String(argv[0]).split(' ')[0] : argv[0])];
}

/** The arguments of a process, as one text (a record from ps holds the whole line, program included). */
const argText = (proc) => ((proc.argv || []).length === 1 ? String(proc.argv[0]) : (proc.argv || []).slice(1).join(' '));

/** Whether this process is Claude Code: named claude, or node/bun running claude-code or claude-agent-sdk. */
function isClaudeCode(proc) {
  if (!proc) return false;
  const names = procNames(proc);
  return names.includes('claude')
    || (names.some((n) => n === 'node' || n === 'bun') && /claude-code|claude-agent-sdk/.test(argText(proc)));
}

/** Whether this process is Claude Code or Codex. Agents are known by name only: a process called so is taken for one. */
function isAgentProcess(proc) {
  if (!proc) return false;
  if (isClaudeCode(proc)) return true;
  const names = procNames(proc);
  return names.includes('codex')
    || (names.some((n) => n === 'node' || n === 'bun') && /@openai\/codex/.test(argText(proc)));
}

const WRAP_START = " && eval '", WRAP_END = /^(?: < \/dev\/null)? && pwd -P >\| \S+$/, QUOTE = `'"'"'`;

/**
 * The command inside Claude Code's wrapper `... && eval '<command>' < /dev/null && pwd -P >| <file>`, else null. Claude
 * Code leaves out ` < /dev/null` when the command reads input of its own (a `<` or a heredoc).
 */
function unwrap(text) {
  for (let at = text.indexOf(WRAP_START); at >= 0; at = text.indexOf(WRAP_START, at + 1)) {
    let i = at + WRAP_START.length, out = '';
    while (i < text.length) {
      if (text.startsWith(QUOTE, i)) { out += "'"; i += QUOTE.length; } else if (text[i] === "'") break; else out += text[i++];
    }
    if (i < text.length && WRAP_END.test(text.slice(i + 1))) return out;
  }
  return null;
}

/** The command an argv carries: the argument after -c or -lc, else argv joined; with wrapped (Claude Code), its wrapper off. */
function commandText(argv, { wrapped = false } = {}) {
  const at = argv.findIndex((a) => a === '-c' || a === '-lc');
  const text = at >= 0 && at + 1 < argv.length ? String(argv[at + 1]) : argv.join(' ');
  const inner = wrapped ? unwrap(text) : null;
  return inner === null ? text : inner;
}

/** pid as the shell an agent started: { pid, start, command }, or null (gone, start differs, or its parent is no agent). */
function readAgentShell(pid, { readProc: read = readProc, start } = {}) {
  const proc = read(pid);
  if (!proc || (start !== undefined && proc.start !== start)) return null;
  return agentShell(proc, read(proc.ppid));
}

function agentShell(proc, parent) {
  if (!isAgentProcess(parent)) return null;
  return { pid: proc.pid, start: proc.start, command: commandText(proc.argv, { wrapped: isClaudeCode(parent) }) };
}

/** The shell the agent started, going up from pid's parent (at most maxDepth parents): { pid, start, command }, or null.
 *  A pid whose own parent is an agent was not run by an agent's shell: null. */
function findAgentCommand(pid, { readProc: read = readProc, maxDepth = 32 } = {}) {
  const self = read(pid);
  if (!self) return null;
  let cur = read(self.ppid);
  if (!cur || isAgentProcess(cur)) return null;
  for (let depth = 0; cur && cur.pid > 1 && depth < maxDepth; depth++) {
    const parent = read(cur.ppid);
    if (!parent) return null;
    if (isAgentProcess(parent)) return agentShell(cur, parent);
    cur = parent;
  }
  return null;
}

/** Whether the command names aw-secret and, as a whole (no [a-z2-7] before or after), the handle. */
function namesHandle(command, handle) {
  if (!/\baw-secret\b/.test(command) || !handle) return false;
  const re = new RegExp(`(^|[^a-z2-7])${handle.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}($|[^a-z2-7])`);
  return re.test(command);
}

module.exports = { readProc, readStarts, isAgentProcess, isClaudeCode, readAgentShell, findAgentCommand, commandText, namesHandle, MAX_COMMAND };
