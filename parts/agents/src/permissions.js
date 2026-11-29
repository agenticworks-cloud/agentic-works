'use strict';
// What a workspace's switches allow a Claude tab to do without asking (note 108).
// Pure rules: no VS Code API, no storage; a host keeps the switches and calls decide().
const fs = require('fs');
const path = require('path');

const ROWS = [
  { id: 'read', label: 'Read files and search them' },
  { id: 'edit', label: 'Edit and create files' },
  { id: 'delete', label: 'Delete files' },
  { id: 'shell', label: 'Run shell commands' },
  { id: 'commit', label: 'git commit' },
  { id: 'push', label: 'git push' },
  { id: 'web', label: 'Fetch from the web' },
  { id: 'mcpRead', label: 'Read from Jira, Confluence, Teams, …' },
  { id: 'mcpChange', label: 'Send, post or change in them' },
  { id: 'agents', label: 'Start sub-agents' },
];
const DEFAULTS = Object.fromEntries(ROWS.map(r => [r.id, r.id !== 'mcpChange']));

/** Real path of p; a path not there yet is its nearest existing ancestor's real path plus the rest. */
function place(p, realpath) {
  const rest = [];
  let cur = path.resolve(p);
  for (;;) {
    try { return path.join(realpath(cur), ...rest); } catch (_) { /* not there */ }
    const up = path.dirname(cur);
    if (up === cur) return path.join(cur, ...rest);
    rest.unshift(path.basename(cur));
    cur = up;
  }
}
const isDir = p => { try { return fs.statSync(p).isDirectory(); } catch (_) { return false; } };

/**
 * The workspace whose switches decide for p, as written in `workspaces`, or null.
 * asDir: p is a tab's working folder (a workspace itself counts); else p is a path a tool names.
 */
function coverOf(p, workspaces, { asDir = false, realpath = fs.realpathSync } = {}) {
  const real = place(p, realpath);
  let best = null;
  for (const w of workspaces) {
    const rw = place(w, realpath);
    const rel = path.relative(rw, real);
    if (rel.startsWith('..') || path.isAbsolute(rel)) continue;
    if (rel === '' && !asDir) continue;
    if (!best || rw.length > best.rw.length) best = { w, rw, rel };
  }
  if (!best) return null;
  if (best.rel === '') return best.w;
  const segs = best.rel.split(path.sep);
  if (segs[0].startsWith('.')) return null;
  if (!asDir && segs.length < 2 && !isDir(real)) return null;
  return best.w;
}

/** Words of one command segment, quotes removed. */
function words(seg) {
  const out = []; let cur = null; let q = '';
  for (const c of seg) {
    if (q) { if (c === q) q = ''; else cur += c; }
    else if (c === '"' || c === "'") { q = c; cur = cur || ''; }
    else if (/\s/.test(c)) { if (cur !== null) out.push(cur); cur = null; }
    else cur = (cur || '') + c;
  }
  if (cur !== null) out.push(cur);
  return out;
}

/** Split on ; & && || | and newlines outside quotes. */
function segments(command) {
  const out = []; let cur = ''; let q = '';
  for (const c of command) {
    if (q) { if (c === q) q = ''; cur += c; }
    else if (c === '"' || c === "'") { q = c; cur += c; }
    else if (';&|\n'.includes(c)) { out.push(cur); cur = ''; }
    else cur += c;
  }
  out.push(cur);
  return out;
}

/** The kinds of thing a shell command does; always includes 'shell'. */
function classifyCommand(command) {
  const kinds = new Set(['shell']);
  for (const seg of segments(String(command || ''))) {
    const w = words(seg);
    let i = 0;
    while (i < w.length) {
      if (/^[A-Za-z_][A-Za-z0-9_]*=/.test(w[i])) i++;
      else if (['sudo', 'env', 'command'].includes(path.basename(w[i]))) { i++; while (w[i] && w[i].startsWith('-')) i++; }
      else break;
    }
    if (i >= w.length) continue;
    const first = path.basename(w[i]);
    if (['rm', 'rmdir', 'unlink'].includes(first)) kinds.add('delete');
    else if (first === 'git') {
      i++;
      while (i < w.length && w[i].startsWith('-')) i += (w[i] === '-C' || w[i] === '-c') ? 2 : 1;
      const sub = w[i];
      if (sub === 'commit') kinds.add('commit');
      else if (sub === 'push') kinds.add('push');
      else if (sub === 'rm') kinds.add('delete');
    }
  }
  return kinds;
}

const READ_TOOLS = new Set(['Read', 'Grep', 'Glob', 'LS', 'NotebookRead']);
const EDIT_TOOLS = new Set(['Edit', 'MultiEdit', 'Write', 'NotebookEdit']);
const READ_WORDS = new Set(['get', 'list', 'search', 'read', 'download', 'find', 'query', 'fetch', 'view', 'show']);

function mcpRow(tool) {
  const m = /^mcp__(.+?)__(.+)$/.exec(tool);
  if (!m || m[1] === 'codebase') return null;
  const w = m[2].toLowerCase().split(/[_-]+/).filter(Boolean);
  if (w.length > 1 && [m[1].toLowerCase(), 'jira', 'confluence'].includes(w[0])) w.shift();
  return READ_WORDS.has(w[0]) ? 'mcpRead' : 'mcpChange';
}

/** The rows a tool call needs and the path it names, or null when switches never answer it. */
function rowsFor(tool, input) {
  input = input || {};
  const named = input.file_path || input.notebook_path || input.path || null;
  if (READ_TOOLS.has(tool)) return { rows: ['read'], path: named };
  if (EDIT_TOOLS.has(tool)) return { rows: ['edit'], path: named };
  if (tool === 'Bash') return { rows: [...classifyCommand(input.command)], path: null };
  if (tool === 'BashOutput' || tool === 'KillShell') return { rows: ['shell'], path: null };
  if (tool === 'WebFetch' || tool === 'WebSearch') return { rows: ['web'], path: null };
  if (tool === 'Task' || tool === 'Agent') return { rows: ['agents'], path: null };
  if (tool.startsWith('mcp__')) { const r = mcpRow(tool); return r && { rows: [r], path: null }; }
  return null;
}

/** { from, rows } when every needed switch is on in the deciding workspace (answer yes), else null. */
function decide({ tool, input, mode, workdir }, { workspaces, valuesOf, realpath }) {
  if (mode === 'plan') return null;
  const r = rowsFor(tool, input);
  if (!r) return null;
  const opts = realpath ? { realpath } : {};
  const from = r.path
    ? coverOf(path.resolve(workdir, r.path), workspaces, opts)
    : coverOf(workdir, workspaces, { ...opts, asDir: true });
  if (!from) return null;
  const values = valuesOf(from);
  return r.rows.every(id => values[id] === true) ? { from, rows: r.rows } : null;
}

/** One line for the transcript: what was let through and by which workspace. */
function describeAllowed(tool, input, from, home) {
  input = input || {};
  const tilde = s => s === home ? '~' : s.startsWith(home + '/') ? '~' + s.slice(home.length) : s;
  let target = input.file_path || input.notebook_path || input.path;
  if (target) target = tilde(target);
  else if (input.command) {
    const c = String(input.command).split(home).join('~');
    target = c.length > 60 ? c.slice(0, 60) + '…' : c;
  } else target = input.url || input.query || '';
  return `${tool}${target ? ' ' + target : ''} — allowed (${tilde(from)})`;
}

module.exports = { ROWS, DEFAULTS, classifyCommand, rowsFor, coverOf, decide, describeAllowed };
