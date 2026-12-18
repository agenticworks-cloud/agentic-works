'use strict';
// Each open ticket as a plain-text file under ~/.cache/agentic-works/copies/jira, and current.jira as a copy of the one in
// front, at the top of ~/.cache/agentic-works, so the agent beside jay can read it (design 101, "How the agent knows the
// ticket in front").
const fs = require('fs'); const path = require('path');
const { toText } = require('./adf');
const { timeLine, timeLineOf, withTime } = require('./frontTime');
const { hideCopy, hideText, holderFor } = require('./secretHide');

const pad = (n) => String(n).padStart(2, '0');
function stamp(iso) {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? '' : `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}
const oneLine = (x) => String(x == null ? '' : x).replace(/[\r\n\u2028\u2029]+/g, ' ');
const safeKey = (key) => String(key).replace(/[^A-Za-z0-9_-]/g, '_');
const who = (p, none) => (p && p.displayName ? oneLine(p.displayName) : none);

// Fixed columns: role and key share 16 characters (a long role eats into the key's padding), status 13, assignee 13.
function row(role, issue, marker, indent = '', hide = (t) => t) {
  const head = (`${indent}${role} `).padEnd(7) + issue.key;
  const status = hide(String((issue.status && issue.status.name) || '')).padEnd(12) + ' ';
  const line = `${(head + ' ').padEnd(16)}${oneLine(status).padEnd(13)}${hide(who(issue.assignee, 'unassigned')).concat(' ').padEnd(13)}${oneLine(hide(String(issue.summary == null ? '' : issue.summary)))}`;
  return marker ? `${line}   ← this ticket` : line;
}

function treeLines(issue, chain, hide) {
  const lines = (chain.path || []).map((p) => row(p.type || 'Parent', p, false, '', hide));
  lines.push(row(`${issue.type || 'Task'} >`, issue, true, '', hide));
  if (issue.isEpic) {
    const depth = new Map([[issue.key, -1]]);
    for (const c of chain.tree || []) {
      const d = (depth.has(c.parentKey) ? depth.get(c.parentKey) : -1) + 1;
      depth.set(c.key, d);
      lines.push(row('Child', c, false, '  '.repeat(d), hide));
    }
  } else {
    for (const c of chain.children || []) lines.push(row('Child', c, false, '', hide));
    for (const s of chain.siblings || []) lines.push(row('Sibling', s, false, '', hide));
  }
  return lines;
}

/** `hide(unit, where?)` (default none) is passed each text people wrote: summaries, description, field values, page titles, comments. */
function formatIssue(issue, comments, total, chain, browseUrl, pages, hide = (t) => t) {
  const h = (x) => oneLine(hide(String(x == null ? '' : x)));
  const head = [
    `# Jira ${oneLine(issue.type || 'Issue')} ${issue.key}: ${h(issue.summary)}`,
    `# ${browseUrl(issue.key)}`,
    '# Written by jay; mirrors this ticket. Other tickets: read their .jira files or use a Jira MCP server with the keys below.',
  ];
  const facts = [`Status: ${h(issue.status && issue.status.name)}`, `Assignee: ${h(who(issue.assignee, 'unassigned'))}`, `Reporter: ${h(who(issue.reporter, 'unknown'))}`];
  if (issue.priority && issue.priority.name) facts.push(`Priority: ${h(issue.priority.name)}`);
  if (issue.duedate) facts.push(`Due: ${h(issue.duedate)}`);
  const cs = comments || [];
  const heading = cs.length < total ? `newest ${cs.length} of ${total}` : `${cs.length} of ${total}`;
  const blocks = cs.map((c) => {
    const where = { from: who(c.author, 'Unknown'), time: stamp(c.created) };
    const body = hide(toText(c.body), where);
    return [`[${where.time}] ${where.from}:`, ...(body ? body.split('\n').map((l) => (l ? '  ' + l : l)) : [])].join('\n');
  });
  return [
    head.join('\n'), '',
    facts.join(' · '),
    `Labels: ${(issue.labels || []).map(h).join(', ') || 'none'}`,
    `Created: ${stamp(issue.created)} · Updated: ${stamp(issue.updated)}`, '',
    '## Tree', ...treeLines(issue, chain || {}, hide), '',
    '## Description', hide(toText(issue.description)) || '(none)', '',
    ...(pages && pages.length ? ['## Confluence pages', ...pages.map((p) => `- ${h(p.title)} — ${oneLine(p.url)}`), ''] : []),
    `## Comments (${heading})`, ...(blocks.length ? [blocks.join('\n\n')] : []),
  ].join('\n') + '\n';
}

function ensureDir(d) { fs.mkdirSync(d, { recursive: true, mode: 0o700 }); fs.chmodSync(d, 0o700); }
/** Writes text to file through a temp file beside it and a rename, directories 700 (dir's and file's own), file 600. */
function atomicWrite(dir, file, text) {
  ensureDir(dir); ensureDir(path.dirname(file));
  const tmp = path.join(path.dirname(file), `.${path.basename(file)}.${process.pid}.tmp`);
  fs.writeFileSync(tmp, text, { mode: 0o600 }); fs.chmodSync(tmp, 0o600);
  fs.renameSync(tmp, file);
}

/** @param dir the copies' folder (issues/ and cache/ under it)
 *  @param currentFile where current.jira goes (none: current.jira in dir)
 *  @param seenFile where seen.json is, for sign-out to delete (none: seen.json in dir)
 *  @param enabled() whether files are written at all (setting jira.agentFiles)
 *  @param now() the time for current.jira's time line (when its ticket was brought to the front)
 *  @param holder secretHide's holderFor(): what is hidden, and what the copies hold (none: the short placeholder)
 *  @param open copiesOpen's list of the copies this window shows (none: this window is the only one)
 *  @param log told what the list could not do */
function createMirror({ dir, currentFile = path.join(dir, 'current.jira'), seenFile = path.join(dir, 'seen.json'), enabled = () => true, browseUrl, now = Date.now, holder = holderFor(undefined), open = null, log = () => {} }) {
  const entries = new Map();   // ticket key -> { file, open }
  const trace = (fn) => { try { return fn(); } catch (e) { log(e); return undefined; } };
  // whether no other window shows the file any more; a list that can't be read or written counts as another window's
  const lastToClose = (file) => (open ? trace(() => open.closed(file)) === true : true);
  const holdKey = (key) => 'jira:' + key;
  const issuesDir = path.join(dir, 'issues');
  const fileFor = (key) => path.join(issuesDir, `${safeKey(key)}.jira`);
  let current = null;

  const atomic = (file, text) => atomicWrite(dir, file, text);
  /** Whether current.jira still shows this ticket: another window may have taken it since. */
  function stillOurs(key, was) { return was === null || was.split('\n', 3).includes(`# ${browseUrl(key)}`); }

  function write(issue, comments, total, chain, pages) {
    if (!enabled()) return null;
    const file = fileFor(issue.key);
    const hiding = holder.hiding();
    const { text, held } = hideCopy((hide) => formatIssue(issue, comments, total, chain, browseUrl, pages, hide), hiding);
    atomic(file, text);
    let e = entries.get(issue.key);
    const fresh = !e || !e.open;
    if (!e) { e = { file, open: true }; entries.set(issue.key, e); }
    e.open = true;
    holder.hold(holdKey(issue.key), `${issue.key}: ${hideText(oneLine(issue.summary), hiding)}`, held);
    if (fresh && open) trace(() => open.opened(file));
    if (current === file) {
      // rewritten only while current.jira still shows this ticket, and keeping the time line it has: the ticket was
      // brought to the front then, not now
      let was = null; try { was = fs.readFileSync(currentFile, 'utf8'); } catch (_) { /* none */ }
      if (stillOurs(issue.key, was)) atomic(currentFile, withTime(text, timeLineOf(was || '')));
    }
    return file;
  }
  /** The ticket's file becomes current.jira, with the time line of now: it was just brought to the front. */
  function setCurrent(file) {
    if (!file || !enabled()) return;
    let text;
    try { text = fs.readFileSync(file, 'utf8'); } catch (_) { return; }   // closed or signed out since
    current = file;
    atomic(currentFile, withTime(text, timeLine(now())));
  }

  /** Removes the agent files only (jira.agentFiles turned off): issue files and current.jira. */
  function clearFiles() {
    let names = []; try { names = fs.readdirSync(issuesDir); } catch (_) { /* none */ }
    for (const n of names) if (n.endsWith('.jira') || n.endsWith('.tmp')) { try { fs.unlinkSync(path.join(issuesDir, n)); } catch (_) { /* gone */ } }
    try { fs.rmdirSync(issuesDir); } catch (_) { /* not empty or gone */ }
    try { fs.unlinkSync(currentFile); } catch (_) { /* none */ }
    current = null;
  }

  return {
    write, setCurrent,
    /** Deletes current.jira (jay switched off) and forgets which ticket was in front. Never throws. */
    dropCurrent() { current = null; try { fs.unlinkSync(currentFile); } catch (_) { /* none */ } },
    /** This tab is closed: its values are released, and the copy goes unless another window's tab shows it. */
    closed(key) {
      const e = entries.get(key); if (e) e.open = false;
      holder.release(holdKey(key));
      if (lastToClose(fileFor(key))) { try { fs.unlinkSync(fileFor(key)); } catch (_) { /* already gone */ } }
    },
    pathFor(key) { const f = fileFor(key); return enabled() && fs.existsSync(f) ? f : null; },
    clearFiles,
    /** Removes everything jay wrote for tickets (signing out): issue files, current.jira, the cache and seen.json. Nothing else beside them. */
    clearAll() {
      clearFiles();
      entries.clear();
      holder.releaseAll();
      if (open) trace(() => open.dispose());
      try { fs.unlinkSync(seenFile); } catch (_) { /* none */ }
      try { fs.rmSync(path.join(dir, 'cache'), { recursive: true, force: true }); } catch (_) { /* none */ }
    },
  };
}

module.exports = { createMirror, formatIssue, stamp, oneLine, atomic: atomicWrite };
