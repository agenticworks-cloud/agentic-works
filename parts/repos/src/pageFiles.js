'use strict';
// The page a repo's tab shows, a commit's or a PR's, as a Markdown file a chat is told of (note 109, "What the chat is
// told"; calls 24 and 25): one per page under ~/.cache/agentic-works/repo-pages/<owner>/<name>/, written again each
// time the page is read, the folders 0700 and the files 0600. An agent reads it, so a commit's author is named by
// login, else by the commit's own name: never "you", never ghost. write never throws.
const os = require('os');
const path = require('path');

const DEFAULT_DIR = path.join(os.homedir(), '.cache', 'agentic-works', 'repo-pages');
// a review as the page says it (media/repo.js)
const DID = { APPROVED: 'approved', CHANGES_REQUESTED: 'requested changes', COMMENTED: 'reviewed', DISMISSED: 'reviewed' };

const oneLine = (x) => String(x == null ? '' : x).replace(/[\r\n\u2028\u2029]+/g, ' ');
// text beside a PR's HTML, escaped as the page escapes it, so that only the cleaned HTML is markup
const esc = (x) => oneLine(x).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const count = (n) => (Number.isFinite(n) && n > 0 ? n : 0);
const html = (h) => (typeof h === 'string' && h.trim() ? h : '');
const objects = (list) => (Array.isArray(list) ? list.filter((x) => x && typeof x === 'object') : []);
/** A time GitHub gave, in ISO 8601; '' for what is no time. */
const iso = (at) => { const t = Date.parse(at); return Number.isFinite(t) ? new Date(t).toISOString().replace('.000Z', 'Z') : ''; };

/** A page's file under the folder: <owner>/<name>/commit-<first 12 of the hash>.md, or …/pr-<number>.md, in lower case. */
function pageName(repo, want) {
  const base = String(repo).toLowerCase();
  if (want.kind === 'commit') return `${base}/commit-${want.sha.slice(0, 12)}.md`;
  return want.kind === 'pull' ? `${base}/pr-${want.number}.md` : null;
}

function createPageFiles({ dir = DEFAULT_DIR, fs = require('fs') } = {}) {
  const root = path.resolve(dir);
  return {
    /**
     * `text` as the file `name` names under the folder, through a temporary file beside it renamed over it; its path.
     * Null for a name that would land outside the folder, `<dir>-evil/x.md` as well as `../x.md`, and for any failure.
     */
    write(name, text) {
      let file;
      try { file = path.resolve(root, name); } catch { return null; }
      if (!file.startsWith(root + path.sep)) return null;
      const tmp = `${file}.${process.pid}.tmp`;
      try {
        fs.mkdirSync(path.dirname(file), { recursive: true, mode: 0o700 });
        fs.chmodSync(root, 0o700);   // mkdir's mode is only for the folders it makes; this one may be older
        fs.rmSync(tmp, { force: true });   // a stale one from a crashed process keeps its old mode otherwise
        fs.writeFileSync(tmp, text, { mode: 0o600 });
        fs.renameSync(tmp, file);
        return file;
      } catch {
        try { fs.unlinkSync(tmp); } catch { /* nothing to remove */ }
        return null;
      }
    },
  };
}

/**
 * A commit's page (note 109, call 21) as Markdown: the title; its address, hash, branch, who and when, its PR and its
 * size; then the whole message as git keeps it, and the files the page lists, with how many more GitHub has.
 */
function commitText({ repo, branch, commit, pr }) {
  const c = commit || {};
  const sha = oneLine(c.sha);
  const files = objects(c.files);
  const total = Math.max(count(c.filesTotal), files.length);
  const left = total - files.length;
  const at = iso(c.at);
  const message = [c.headline, c.rest].filter((s) => typeof s === 'string' && s).join('\n\n');
  return `${[
    `# Commit ${sha.slice(0, 7)} in ${repo}: ${oneLine(c.headline)}`, '',
    `- Address: https://github.com/${repo}/commit/${sha}`,
    `- Hash: ${sha}`,
    ...(branch ? [`- Branch: ${oneLine(branch)}`] : []),
    `- By: ${oneLine(c.login || c.name || 'unknown')}${at ? `, ${at}` : ''}`,
    ...(pr && Number.isInteger(pr.number) ? [`- PR: #${pr.number}, https://github.com/${repo}/pull/${pr.number}`] : []),
    `- Size: +${count(c.additions)} −${count(c.deletions)} in ${total}${c.filesMore ? '+' : ''} ${total === 1 ? 'file' : 'files'}`,
    '', '## Message', '', message || '(none)',
    '', '## Files', '',
    ...(files.length ? files.map((f) => `- ${oneLine(f.path)} +${count(f.additions)} −${count(f.deletions)}`) : ['(none)']),
    ...(left > 0 ? [`- and ${left} more ${left === 1 ? 'file' : 'files'} on GitHub`] : []),
  ].join('\n')}\n`;
}

/**
 * A PR's page (note 106, "The PR page") as Markdown, written from the page the tab drew, its HTML cleaned there
 * (clean.js): the title; its address, state, author and branches, size and commits; then the description, and a
 * section for each comment and review, with its comments on lines.
 */
function pullText({ repo, page }) {
  const p = page || {};
  const state = p.state === 'MERGED' ? 'Merged' : p.state === 'CLOSED' ? 'Closed' : p.isDraft ? 'Draft' : 'Open';
  const commits = count(p.commits && p.commits.total);
  const heads = (Array.isArray(p.commits && p.commits.headlines) ? p.commits.headlines : []).slice(0, 3).map(esc);
  const more = commits - heads.length;
  const out = [
    `# PR #${esc(p.number)} in ${repo}: ${esc(p.title)}`, '',
    `- Address: https://github.com/${repo}/pull/${esc(p.number)}`,
    `- State: ${state}`,
    `- By: ${esc(p.author || 'ghost')}, into ${esc(p.base)} from ${esc(p.head)}`,
    `- Size: +${count(p.additions)} −${count(p.deletions)} in ${count(p.changedFiles)} ${count(p.changedFiles) === 1 ? 'file' : 'files'}`,
    `- Commits: ${commits}${heads.length ? ` (${heads.join(' · ')}${more > 0 ? ` · and ${more} more` : ''})` : ''}`,
    '', '## Description', '', html(p.bodyHtml) || '(none)',
  ];
  for (const it of objects(p.timeline)) {
    const did = it.kind === 'comment' ? 'commented' : DID[it.state] || 'reviewed';
    out.push('', `## ${esc(it.login || 'ghost')} ${did} ${iso(it.at)}`.trimEnd());
    if (html(it.bodyHtml)) out.push('', it.bodyHtml);
    for (const l of objects(it.lines)) {
      out.push('', `### ${esc(l.path)}${l.line != null ? ` line ${esc(l.line)}` : ''}`);
      if (html(l.bodyHtml)) out.push('', l.bodyHtml);
    }
  }
  return `${out.join('\n')}\n`;
}

module.exports = { DEFAULT_DIR, pageName, createPageFiles, commitText, pullText };
