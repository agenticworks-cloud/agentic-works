'use strict';
// Each open Confluence page as a plain-text file under ~/.cache/agentic-works/copies/jira, and current.confluence as a copy
// of the one in front, at the top of ~/.cache/agentic-works, so the agent beside jay can read it (the page version of mirror.js).
const fs = require('fs'); const path = require('path');
const { toText, withFileNames } = require('./adf');
const { atomic, stamp, oneLine } = require('./mirror');
const { timeLine, timeLineOf, withTime } = require('./frontTime');
const { hideCopy, hideText, holderFor } = require('./secretHide');

const safe = (s) => String(s).replace(/[^A-Za-z0-9_-]/g, '_');
const indent = (text, pad) => text.split('\n').map((l) => (l ? pad + l : l));

/** `hide(unit, where?)` (default none) is passed each text people wrote: the title, the body, the comments, the children's titles and the path. */
function formatPage(view, hide = (t) => t) {
  const { page } = view;
  const h = (x) => oneLine(hide(String(x == null ? '' : x)));
  const names = view.names || new Map();
  const nameOf = (id) => oneLine(names.get(id) || 'Unknown');
  const textOf = (adf) => toText(withFileNames(adf, view.fileNames));
  const body = hide(textOf(page.adf));
  const v = page.version || {};
  const head = [
    `# Confluence page ${page.id}: ${h(page.title)}`,
    `# ${page.webUrl}`,
    '# Written by jay; mirrors this page. Other pages: read their .confluence files or use a Confluence MCP server.',
  ];
  const facts = `Space: ${view.spaceKey} (${h(view.spaceName)}) · Version: ${v.number} · Author: ${oneLine(view.authorName || 'unknown')} · Updated: ${stamp(v.createdAt)} by ${oneLine(view.editorName || 'unknown')}`;

  const whereOf = (c) => ({ from: nameOf(c.authorId), time: stamp(c.createdAt) });
  const block = (c, lead, pad) => [`${lead}[${stamp(c.createdAt)}] ${nameOf(c.authorId)}:`, ...indent(hide(textOf(c.adf), whereOf(c)), pad)].join('\n');
  const footer = view.footer || [];
  const total = view.footerTotal == null ? footer.length : view.footerTotal;
  const heading = footer.length < total ? `newest ${footer.length} of ${total}` : `${footer.length} of ${total}`;
  const footerBlocks = footer.map((c) => [block(c, '', '  '), ...(c.replies || []).map((r) => block(r, '  ↳ ', '      '))].join('\n'));

  const one = (c, lead) => `${lead}[${stamp(c.createdAt)}] ${nameOf(c.authorId)}: ${oneLine(hide(textOf(c.adf), whereOf(c)))}`;
  const inlineBlocks = (view.inline || []).map((c) => [`> ${h(c.quote)}`, one(c, ''), ...(c.replies || []).map((r) => one(r, '  ↳ '))].join('\n'));

  // a file's name can look like a key: a screenshot's SCR-20261218-klmn.png
  const keys = [...new Set(body.replace(/\[(?:image|file): .*?\]/g, '').match(/\b[A-Z][A-Z0-9_]+-\d+\b/g) || [])];
  const children = view.children || [];
  const out = [
    head.join('\n'), '',
    facts,
    ...((view.path || []).length ? [`Path: ${view.path.map((p) => h(p.title)).join(' › ')}`] : []), '',
    '## Body', body || '(none)', '',
    `## Comments (${heading})`, ...(footerBlocks.length ? [footerBlocks.join('\n\n'), ''] : ['']),
  ];
  if (inlineBlocks.length) out.push('## Inline comments', inlineBlocks.join('\n\n'), '');
  if (children.length) out.push('## Children', ...children.map((c) => `- ${h(c.title)} (${c.id})`), '');
  if (keys.length) out.push('## Jira keys', keys.join(', '), '');
  while (out[out.length - 1] === '') out.pop();
  return out.join('\n') + '\n';
}

/** @param dir the copies' folder (pages/ under it)
 *  @param currentFile where current.confluence goes (none: current.confluence in dir); its temp is made beside it
 *  @param enabled() whether files are written at all (setting jira.agentFiles)
 *  @param now() the time for current.confluence's time line (when its page was brought to the front)
 *  @param holder secretHide's holderFor(): what is hidden, and what the copies hold (none: the short placeholder)
 *  @param open copiesOpen's list of the copies this window shows (none: this window is the only one)
 *  @param log told what the list could not do */
function createPageMirror({ dir, currentFile = path.join(dir, 'current.confluence'), enabled = () => true, now = Date.now, holder = holderFor(undefined), open = null, log = () => {} }) {
  const entries = new Map();   // 'SPACE-id' -> { open }
  const trace = (fn) => { try { return fn(); } catch (e) { log(e); return undefined; } };
  // whether no other window shows the file any more; a list that can't be read or written counts as another window's
  const lastToClose = (file) => (open ? trace(() => open.closed(file)) === true : true);
  const holdKey = (spaceKey, id) => 'confluence:' + safe(spaceKey) + '-' + safe(id);
  const pagesDir = path.join(dir, 'pages');
  const fileFor = (spaceKey, id) => path.join(pagesDir, `${safe(spaceKey)}-${safe(id)}.confluence`);
  let current = null;

  /** Whether current.confluence still shows this page: another window may have taken it since. */
  function stillOurs(url, was) { return was === null || was.split('\n', 3).includes(`# ${url}`); }

  function write(view) {
    if (!enabled()) return null;
    const file = fileFor(view.spaceKey, view.page.id);
    const hiding = holder.hiding();
    const { text, held } = hideCopy((hide) => formatPage(view, hide), hiding);
    atomic(dir, file, text);
    const hk = holdKey(view.spaceKey, view.page.id);
    let e = entries.get(hk);
    const fresh = !e || !e.open;
    if (!e) { e = { open: true }; entries.set(hk, e); }
    e.open = true;
    holder.hold(hk, hideText(oneLine(view.page.title), hiding), held);
    if (fresh && open) trace(() => open.opened(file));
    if (current === file) {
      // rewritten only while current.confluence still shows this page, and keeping the time line it has: the page was
      // brought to the front then, not now
      let was = null; try { was = fs.readFileSync(currentFile, 'utf8'); } catch (_) { /* none */ }
      if (stillOurs(view.page.webUrl, was)) atomic(dir, currentFile, withTime(text, timeLineOf(was || '')));
    }
    return file;
  }
  /** The page's file becomes current.confluence, with the time line of now: it was just brought to the front. */
  function setCurrent(file) {
    if (!file || !enabled()) return;
    let text;
    try { text = fs.readFileSync(file, 'utf8'); } catch (_) { return; }   // closed or signed out since
    current = file;
    atomic(dir, currentFile, withTime(text, timeLine(now())));
  }
  /** Removes the agent files only (jira.agentFiles turned off): page files and current.confluence. */
  function clearFiles() {
    let names = []; try { names = fs.readdirSync(pagesDir); } catch (_) { /* none */ }
    for (const n of names) if (n.endsWith('.confluence') || n.endsWith('.tmp')) { try { fs.unlinkSync(path.join(pagesDir, n)); } catch (_) { /* gone */ } }
    try { fs.rmdirSync(pagesDir); } catch (_) { /* not empty or gone */ }
    try { fs.unlinkSync(currentFile); } catch (_) { /* none */ }
    current = null;
  }

  return {
    write, setCurrent, clearFiles,
    /** Deletes current.confluence (jay switched off) and forgets which page was in front. Never throws. */
    dropCurrent() { current = null; try { fs.unlinkSync(currentFile); } catch (_) { /* none */ } },
    /** This tab is closed: its values are released, and the copy goes unless another window's tab shows it. */
    closed(spaceKey, id) {
      const e = entries.get(holdKey(spaceKey, id)); if (e) e.open = false;
      holder.release(holdKey(spaceKey, id));
      const file = fileFor(spaceKey, id);
      if (lastToClose(file)) { try { fs.unlinkSync(file); } catch (_) { /* already gone */ } }
    },
    pathFor(spaceKey, id) { const f = fileFor(spaceKey, id); return enabled() && fs.existsSync(f) ? f : null; },
    /** Signing out: everything jay wrote for pages. */
    clearAll() {
      clearFiles();
      entries.clear();
      holder.releaseAll();
      if (open) trace(() => open.dispose());
    },
  };
}

module.exports = { createPageMirror, formatPage };
