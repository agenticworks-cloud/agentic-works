'use strict';
// The page a repo's tab shows, a commit's or a PR's, as a Markdown file a chat is told of (note 109, "What the chat is
// told"; calls 24 and 25): one per page under ~/.cache/agentic-works/copies/repos/<owner>/<name>/, written again each
// time the page is read, the folders 0700 and the files 0600. An agent reads it, so a commit's author is named by
// login, else by the commit's own name: never "you", never ghost. write never throws.
const os = require('os');
const path = require('path');

const DEFAULT_DIR = path.join(os.homedir(), '.cache', 'agentic-works', 'copies', 'repos');
// a review as the page says it (media/repo.js)
const DID = { APPROVED: 'approved', CHANGES_REQUESTED: 'requested changes', COMMENTED: 'reviewed', DISMISSED: 'reviewed' };

const oneLine = (x) => String(x == null ? '' : x).replace(/[\r\n\u2028\u2029]+/g, ' ');
// text beside a PR's HTML, escaped as the page escapes it, so that only the cleaned HTML is markup
const esc = (x) => oneLine(x).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const count = (n) => (Number.isFinite(n) && n > 0 ? n : 0);
const html = (h) => (typeof h === 'string' && h.trim() ? h : '');
const objects = (list) => (Array.isArray(list) ? list.filter((x) => x && typeof x === 'object') : []);
// people as the page lists them: a, b and c
const names = (list) => (list.length < 2 ? list.join('') : `${list.slice(0, -1).join(', ')} and ${list[list.length - 1]}`);
/** A time GitHub gave, in ISO 8601; '' for what is no time. */
const iso = (at) => { const t = Date.parse(at); return Number.isFinite(t) ? new Date(t).toISOString().replace('.000Z', 'Z') : ''; };

/** A page's file under the folder: <owner>/<name>/commit-<first 12 of the hash>.md, or …/pr-<number>.md, in lower case. */
function pageName(repo, want) {
  const base = String(repo).toLowerCase();
  if (want.kind === 'commit') return `${base}/commit-${want.sha.slice(0, 12)}.md`;
  return want.kind === 'pull' ? `${base}/pr-${want.number}.md` : null;
}

// the copies of the page in front, one per label (note 113), at the top of ~/.cache/agentic-works
const CURRENT = { PR: 'current-pr.md', commit: 'current-commit.md' };

/**
 * `dir` holds the pages; `currentDir`, which is `dir` unless given, holds the two current files (CURRENT), which are
 * written at the top of ~/.cache/agentic-works, beside the other parts' current.* files, and not under the pages.
 */
function createPageFiles({ dir = DEFAULT_DIR, currentDir = dir, fs = require('fs') } = {}) {
  const root = path.resolve(dir);
  const currentRoot = path.resolve(currentDir);
  const isCurrent = (name) => Object.values(CURRENT).includes(name);
  /** The folder `name` is under: the current files' folder for one of them, else the pages'. */
  const baseOf = (name) => (isCurrent(name) ? currentRoot : root);
  /** The file `name` names under its folder; null for a name that would land outside it. */
  const inside = (name) => {
    const base = baseOf(name);
    let file;
    try { file = path.resolve(base, name); } catch { return null; }
    return file.startsWith(base + path.sep) ? file : null;
  };
  return {
    /**
     * `text` as the file `name` names under the folder, through a temporary file beside it renamed over it; its path.
     * Null for a name that would land outside the folder, `<dir>-evil/x.md` as well as `../x.md`, and for any failure.
     */
    write(name, text) {
      const file = inside(name);
      if (!file) return null;
      const tmp = `${file}.${process.pid}.tmp`;
      try {
        fs.mkdirSync(path.dirname(file), { recursive: true, mode: 0o700 });
        fs.chmodSync(baseOf(name), 0o700);   // mkdir's mode is only for the folders it makes; this one may be older
        fs.rmSync(tmp, { force: true });   // a stale one from a crashed process keeps its old mode otherwise
        fs.writeFileSync(tmp, text, { mode: 0o600 });
        fs.renameSync(tmp, file);
        return file;
      } catch {
        try { fs.unlinkSync(tmp); } catch { /* nothing to remove */ }
        return null;
      }
    },
    /** The text of the file `name` names under the folder; null when there is none, it cannot be read or `name` is outside. */
    read(name) {
      const file = inside(name);
      if (!file) return null;
      try { return fs.readFileSync(file, 'utf8'); } catch { return null; }
    },
    /** The file `name` names under the folder removed; nothing for one that is not there, a folder or outside. */
    remove(name) {
      const file = inside(name);
      if (!file) return;
      try { fs.unlinkSync(file); } catch { /* nothing to remove */ }
    },
  };
}

/**
 * A commit's page (note 109, call 21) as Markdown: the title; its address, hash, branch, who and when, its PR and its
 * size; then its message, put back together as the headline, a blank line and the rest; and the files the page lists,
 * with how many more GitHub has.
 */
function commitText({ repo, branch, commit, pr, hide = (unit) => unit }) {
  const c = commit || {};
  // what people wrote goes through `hide` as written, before oneLine() puts it on one line (note 123)
  const where = { from: String(c.login || c.name || 'unknown'), time: iso(c.at) };
  const hid = (x) => (typeof x === 'string' && x ? hide(x, where) : x);
  const sha = oneLine(c.sha);
  const files = objects(c.files);
  const total = Math.max(count(c.filesTotal), files.length);
  const left = total - files.length;
  const at = iso(c.at);
  const message = hid([c.headline, c.rest].filter((s) => typeof s === 'string' && s).join('\n\n'));
  return `${[
    `# Commit ${sha.slice(0, 7)} in ${repo}: ${oneLine(hid(c.headline))}`, '',
    `- Address: https://github.com/${repo}/commit/${sha}`,
    `- Hash: ${sha}`,
    ...(branch ? [`- Branch: ${oneLine(branch)}`] : []),
    `- By: ${oneLine(c.login || c.name || 'unknown')}${at ? `, ${at}` : ''}`,
    ...(pr && Number.isInteger(pr.number) ? [`- PR: #${pr.number}, https://github.com/${repo}/pull/${pr.number}`] : []),
    `- Size: +${count(c.additions)} −${count(c.deletions)} in ${total}${c.filesMore ? '+' : ''} ${total === 1 ? 'file' : 'files'}`,
    '', '## Message', '', message || '(none)',
    '', '## Files', '',
    ...(files.length ? files.map((f) => `- ${oneLine(f.path)} +${count(f.additions)} −${count(f.deletions)}`) : ['(none)']),
    // with more pages of files on GitHub, that many and more, as the size says
    ...(left > 0 ? [`- and ${left}${c.filesMore ? '+' : ''} more ${left === 1 ? 'file' : 'files'} on GitHub`] : []),
  ].join('\n')}\n`;
}

/**
 * A PR's page (note 106, "The PR page") as Markdown, written from the page the tab drew, its HTML cleaned there
 * (clean.js): the title; then a line for each thing the page shows, each only when it shows it (note 109, call 24):
 * its address, state, author and branches, who merged it, when it was opened and last updated, its size and commits,
 * the PRs panel's line, its checks, who asked for changes and who approved, and how many earlier comments are on
 * GitHub alone; then the description, and a section for each comment and review, with its comments on lines.
 */
function pullText({ repo, page, hide = (unit) => unit }) {
  const p = page || {};
  // what people wrote goes through `hide` as written, before esc() and oneLine() (note 123); each unit with its author and
  // time. A body is HTML: it goes through hide.html, which reads it as the page shows it
  const through = (fn) => (from, at) => (x) => (typeof x === 'string' && x ? fn(x, { from: String(from || 'ghost'), time: iso(at) }) : x);
  const hidBy = through(hide), htmlBy = through(typeof hide.html === 'function' ? hide.html : hide);
  const hidP = hidBy(p.author, p.createdAt);
  const state = p.state === 'MERGED' ? 'Merged' : p.state === 'CLOSED' ? 'Closed' : p.isDraft ? 'Draft' : 'Open';
  const commits = count(p.commits && p.commits.total);
  const heads = (Array.isArray(p.commits && p.commits.headlines) ? p.commits.headlines : []).slice(0, 3).map((h) => esc(hidP(h)));
  const more = commits - heads.length;
  const opened = iso(p.createdAt);
  const updated = iso(p.updatedAt);
  // the PRs panel's line in plain words, as the page writes it for a PR the panel does not track, with the extra the
  // panel's row shows (unresolved comments, findings) for one it does; a merged or closed PR has none
  const said = (p.line && p.line.text) || (p.tracked && p.tracked.text);
  const extra = p.tracked && p.tracked.extraText;
  // the checks, as the page counts them
  const c = p.checks || {};
  let checks = '';
  if (count(c.total)) {
    checks = `${count(c.passed)} of ${count(c.total)} passed`;
    if (count(c.failed)) checks += `, ${count(c.failed)} failed`;
    if (count(c.running)) checks += `, ${count(c.running)} running`;
  }
  // the reviews the page names: who asked for changes, and who approved
  const reviewers = objects(p.reviewers);
  const by = (s) => reviewers.filter((r) => r.state === s).map((r) => esc(r.login || 'ghost'));
  const asked = by('CHANGES_REQUESTED');
  const approved = by('APPROVED');
  const reviews = [];
  if (asked.length) reviews.push(`changes requested by ${names(asked)}`);
  if (approved.length) reviews.push(`${names(approved)} approved`);
  const out = [
    `# PR #${esc(p.number)} in ${repo}: ${esc(hidP(p.title))}`, '',
    `- Address: https://github.com/${repo}/pull/${esc(p.number)}`,
    `- State: ${state}`,
    `- By: ${esc(p.author || 'ghost')}, into ${esc(p.base)} from ${esc(p.head)}`,
    ...(p.mergedBy ? [`- Merged by: ${esc(p.mergedBy)}`] : []),
    ...(opened ? [`- Opened: ${opened}`] : []),
    ...(updated ? [`- Updated: ${updated}`] : []),
    `- Size: +${count(p.additions)} −${count(p.deletions)} in ${count(p.changedFiles)} ${count(p.changedFiles) === 1 ? 'file' : 'files'}`,
    `- Commits: ${commits}${heads.length ? ` (${heads.join(' · ')}${more > 0 ? ` · and ${more} more` : ''})` : ''}`,
    ...(said ? [`- Status: ${esc(said)}${extra ? ` · ${esc(extra)}` : ''}`] : []),
    ...(checks ? [`- Checks: ${checks}`] : []),
    ...(reviews.length ? [`- Reviews: ${reviews.join(' · ')}`] : []),
    // the timeline below is cut: the page says so, and so does the file
    ...(count(p.earlier) ? [`- Earlier comments: ${count(p.earlier)} on GitHub, not in this file`] : []),
    '', '## Description', '', html(htmlBy(p.author, p.createdAt)(p.bodyHtml)) || '(none)',
  ];
  for (const it of objects(p.timeline)) {
    const did = it.kind === 'comment' ? 'commented' : DID[it.state] || 'reviewed';
    out.push('', `## ${esc(it.login || 'ghost')} ${did} ${iso(it.at)}`.trimEnd());
    if (html(it.bodyHtml)) out.push('', htmlBy(it.login, it.at)(it.bodyHtml));
    for (const l of objects(it.lines)) {
      out.push('', `### ${esc(l.path)}${l.line != null ? ` line ${esc(l.line)}` : ''}`);
      if (html(l.bodyHtml)) out.push('', htmlBy(l.login || it.login, l.at || it.at)(l.bodyHtml));
    }
  }
  return `${out.join('\n')}\n`;
}

/**
 * The Open chat spec for the commit or PR a page's file holds (commitText's and pullText's heads), as the page's Ask
 * sends it; null for any other text. For a tab whose first turn read the file (note 111, *A tab that read an item*). A
 * PR's is worded as the PRs part's prChatSpec words it (that part's code is not this one's to require), with its
 * address, so the Agents part can look for the chat that made the PR.
 */
function specOfPageFile(text) {
  const lines = String(text || '').split('\n', 12);
  const unesc = (s) => s.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');
  const field = (name) => { const l = lines.find((x) => x.startsWith(`- ${name}: `)); return l ? l.slice(name.length + 4).trim() : ''; };
  const c = /^# Commit [0-9a-f]{7} in ([^\s:]+\/[^\s:]+): (.*)$/.exec(lines[0] || '');
  if (c) {
    const sha = field('Hash');
    if (!/^[0-9a-f]{40}$/.test(sha)) return null;
    const repo = c[1], title = c[2];
    return {
      key: 'commit:' + repo.toLowerCase() + '@' + sha, name: sha.slice(0, 7), tooltip: repo + '@' + sha + (title ? ' ' + title : ''),
      about: `This chat is about the commit ${sha} in ${repo}${title ? ': ' + title : ''}.`,
    };
  }
  const p = /^# PR #(\d+) in ([^\s:]+\/[^\s:]+): (.*)$/.exec(lines[0] || '');
  if (!p) return null;
  const number = Number(p[1]), repo = p[2], title = unesc(p[3]);
  const named = `${repo}#${number}` + (title ? ' ' + title : '');
  return { key: `pr:${repo.toLowerCase()}#${number}`, name: `PR-${number}`, tooltip: named, about: `This chat is about ${named}.`, pr: { url: `https://github.com/${repo}/pull/${number}` } };
}

module.exports = { DEFAULT_DIR, CURRENT, pageName, createPageFiles, commitText, pullText, specOfPageFile };
