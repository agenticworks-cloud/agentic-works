'use strict';
// The comment the review posts on the PR. It is built from the structured findings and quotes nothing: not the PR, not
// the private rules, not a credential (note 911, "How it decides and reports").
const { hasWord } = require('./words');
const { SOURCES } = require('./prompt');

const MARKER = '<!-- security-review -->';
const MERGE_MARKER = '<!-- security-review:merge -->';
const MERGE_LINE = /^<!-- security-review:merge -->$/m; // at a line's start only: a path can't hold a newline
const CREDENTIAL = 'looks like a credential';
const PRIVATE = 'matches a private rule';
const STEERING = 'text that tries to steer the review';
const ELSEWHERE = 'somewhere in this PR';
const ELSEWHERE_READ = 'somewhere in what it read'; // 'tree' and 'merges': there is no PR
const PRIVATE_PATH = 'a path that matches a private rule';
const MAX_ROWS = 100;
const BUDGET = 60000; // characters; GitHub allows 65,536 in a comment
const SHOWN_PATH = 200;
const PR_FIELDS = ['pr_title', 'pr_branch', 'pr_description']; // the PR's own fields: no path, line or commit

const shortOf = (s) => String(s || '').replace(/[^0-9a-f]/gi, '').slice(0, 7);
const commitsOf = (material) => (material && material.commits) || [];
const commitFor = (material, short) => commitsOf(material).find((c) => c.short === short) || null;

const isMerges = (scope) => scope === 'merges';
const isCheck = (scope) => scope === 'tree' || scope === 'merges';

/**
 * True when the finding's path or commit is one the material doesn't have, or its place isn't one the scope shows: a
 * PR field in 'tree' or 'merges', a commit's message or author in 'tree', a commit's author in 'merges'. Its line is
 * where()'s to check.
 */
function outside(f, material, scope = 'pr') {
  if (!material) return true;
  if (PR_FIELDS.includes(f.source)) return isCheck(scope);
  if (f.source === 'commit_author') return scope === 'tree' || isMerges(scope) || !commitFor(material, f.commit);
  if (f.source === 'commit_message') return scope === 'tree' || !commitFor(material, f.commit);
  if (typeof f.path !== 'string' || !(material.paths || []).includes(f.path)) return true;
  return f.commit != null && !commitFor(material, f.commit);
}

/**
 * A path for a code span: no backticks, control and invisible characters shown as `?`, cut short, `|` escaped.
 * `text` is null when the path, raw or as shown, holds a private word: it is never shown then.
 */
function showPath(p, matchers = []) {
  const raw = String(p);
  const plain = raw.replace(/`/g, '').replace(/[\p{Cc}\p{Cf}\p{Zl}\p{Zp}]/gu, '?');
  const cut = plain.length > SHOWN_PATH ? `${plain.slice(0, SHOWN_PATH)}...` : plain;
  if ([raw, plain, cut].some((t) => hasWord(matchers, t))) return null;
  return cut.replace(/\|/g, '\\|');
}
const pathSpan = (p, matchers) => { const t = showPath(p, matchers); return t == null ? null : `\`${t}\``; };

/** True when line `line` of path `p` was read, from any commit; only then is the number shown, never one made up. */
const wasRead = (material, p, line) =>
  ((material && material.lines) || []).some((l) => l.path === p && l.line === line);

function where(f, { matchers = [], material = null, scope = 'pr' } = {}) {
  const commit = f.commit != null ? shortOf(f.commit) : null;
  const line = Number.isInteger(f.line) && wasRead(material, f.path, f.line) ? f.line : null;
  const named = f.path != null && !PR_FIELDS.includes(f.source);
  if (named && (showPath(f.path, matchers) == null || (f.kind === 'private' && f.source === 'path'))) {
    return PRIVATE_PATH + (line != null ? `, line ${line}` : '');
  }
  if (outside(f, material, scope)) return isCheck(scope) ? ELSEWHERE_READ : ELSEWHERE;
  const merge = isMerges(scope) && commit ? ` in the merge \`${commit}\`` : null;
  switch (f.source) {
    case 'pr_title': return "the PR's title";
    case 'pr_branch': return "the PR's branch name";
    case 'pr_description': return "the PR's description";
    case 'commit_message': return merge ? `the title of the merge \`${commit}\`` : `commit \`${commit}\`, message`;
    case 'commit_author': return `commit \`${commit}\`, author or committer`;
    case 'image': return `the image ${pathSpan(f.path, matchers)}`
      + (merge ? merge : commit ? ` in commit \`${commit}\` (an earlier version in this PR; merging keeps it)` : '');
    case 'path': return `the path ${pathSpan(f.path, matchers)}`;
    default: {
      if (line == null) return `the path ${pathSpan(f.path, matchers)}${merge || ''}`;
      const at = `\`${showPath(f.path, matchers)}:${line}\``;
      if (merge) return at + merge;
      return commit ? `${at} in commit \`${commit}\` (removed later in this PR; merging keeps it)` : at;
    }
  }
}

/** The text a finding points at, which its note must not repeat. */
function pointedAt(f, material) {
  const m = material || { lines: [], commits: [], pr: {} };
  switch (f.source) {
    case 'file': return (m.lines || []).filter((l) => l.path === f.path).map((l) => l.text).join('\n');
    case 'path': return String(f.path);
    case 'commit_message': { const c = commitFor(m, f.commit); return c ? c.message : ''; }
    case 'commit_author': {
      const c = commitFor(m, f.commit);
      return c ? [c.author, c.committer].filter(Boolean).map((p) => `${p.name}\n${p.email}`).join('\n') : '';
    }
    case 'pr_title': return String((m.pr && m.pr.title) || '');
    case 'pr_branch': return String((m.pr && m.pr.branch) || '');
    case 'pr_description': return String((m.pr && m.pr.body) || '');
    default: return '';
  }
}

/**
 * A note's cleaning, and that of every text a note is compared with: a character outside a small plain set becomes a
 * space, whitespace collapses, and `://` and `www.` are taken out until none is left, so no mention or link can form.
 */
function clean(text) {
  let t = String(text).replace(/[^A-Za-z0-9 .,:;'()/_-]/g, ' ').replace(/\s+/g, ' ').trim();
  while (/:\/\/|www\./i.test(t)) t = t.replace(/:\/\/|www\./gi, '');
  return t;
}

/** A text for comparing only: lowercase, every run of characters other than a-z and 0-9 one space, trimmed. */
const squash = (text) => String(text).toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();

/** True when any `size` characters in a row of `note` appear in `text`, in any case. */
function repeats(note, text, size = 8) {
  const n = note.toLowerCase(); const t = text.toLowerCase();
  for (let i = 0; i + size <= n.length; i++) if (t.includes(n.slice(i, i + size))) return true;
  return false;
}

const keyShaped = (note) => (note.match(/[A-Za-z0-9_-]{12,}/g) || [])
  .some((r) => /[A-Za-z]/.test(r) && /[0-9]/.test(r));

/**
 * A finding's note as the comment shows it. A credential's is the model's note, cleaned and cut, or the fixed words
 * when it holds a private word, anything shaped like a key, 8 characters in a row of the text it points at (as written
 * or cleaned) or of PRIVATE_WORDS, or 20 of PRIVATE_RULES, both cleaned, or the same compared again with every
 * run of characters other than a-z and 0-9 as one space.
 */
function noteFor(f, { matchers = [], material = null, privateWordsText = '', privateRulesText = '',
  scope = 'pr' } = {}) {
  if (f.kind === 'private') return PRIVATE;
  if (f.kind === 'steering') return STEERING;
  if (!SOURCES.includes(f.source) || f.source === 'image' || outside(f, material, scope)) return CREDENTIAL;
  const raw = String(f.note == null ? '' : f.note);
  const note = clean(raw).slice(0, 120).trim();
  const at = pointedAt(f, material);
  if (!note || hasWord(matchers, raw) || hasWord(matchers, note) || keyShaped(note) || repeats(note, at)
    || repeats(note, clean(at)) || repeats(note, clean(privateWordsText))
    || repeats(note, clean(privateRulesText), 20) || repeats(squash(note), squash(at))
    || repeats(squash(note), squash(privateWordsText)) || repeats(squash(note), squash(privateRulesText), 20)) {
    return CREDENTIAL;
  }
  return note;
}

const WHY = { binary: 'a binary file', 'image too large': 'an image over 5 MB',
  'unreadable name': "a name that isn't valid UTF-8" };

function headline(outcome, { count = 0, failure = null, partial = false } = {}) {
  switch (outcome) {
    case 'nothing': return 'found nothing in what it read.';
    case 'held': return 'found nothing, but this PR changes `.github/`, so it won\'t merge by itself; merge it by hand '
      + 'after reading that change.';
    case 'dependabot': return "found nothing, but this PR is Dependabot's, so it won't merge by itself; merge it by "
      + 'hand after running the tests on its branch.';
    case 'findings': return `${count} ${count === 1 ? 'finding' : 'findings'}, so it won't merge by itself.`;
    case 'not-reviewed': return "it could not read everything, so it won't merge by itself.";
    case 'failed': return `${partial ? 'stopped partway' : 'could not run'}: `
      + `${failure || 'the review did not finish'}; it won't merge by itself.`;
    case 'fork': return "this PR is from a fork, so it was not reviewed and won't merge by itself; merge it by hand "
      + 'after reading it.';
    default: return 'no result.';
  }
}

/** What a PR of Dependabot's needs before a merge by hand, whatever the review found: nobody has run its tests. */
const TEST_FIRST = ['Nobody has run the tests on it: run them on its branch first.',
  "Check each new version's date with `npm view <package> time`: in the root's lockfile and",
  "`.github/security-review`'s, a version should be a week old, else wait, or merge knowing.",
  "Then run `make deps` and `make test`, and `make test-package` if the root's lockfile changed.",
  "`make deps` doesn't install `.github/security-review`'s packages: if its lockfile changed, also run",
  '`npm ci --ignore-scripts` there and load the SDK, as note 911 says.',
  'Then merge it by hand.'].join(' ');

const ADVICE = {
  held: 'Read the change to `.github/` yourself first.',
  findings: ['If a finding is a real credential, it has been pushed to GitHub, so change it.',
    'Merging keeps every commit, so build the branch again without the commit that added it.',
    'If a finding is a false alarm, merge it by hand on GitHub.'].join(' '),
  'not-reviewed': 'Read those files yourself, then merge it by hand.',
  failed: "Push a commit, or edit the PR's title or description, to run it again; or read the PR yourself and merge "
    + 'it by hand.',
};

/**
 * Adds the findings table and the not-reviewed list to `out`, as the comment and the check's summary both show them:
 * rows are kept within the comment's budget, which counts what `out` holds already.
 */
function addSections(out, findings, ctx) {
  const { matchers, material } = ctx;
  let used = out.join('\n').length;
  const take = (rows, cap, make, end) => {
    const kept = [];
    for (const r of rows.slice(0, cap)) {
      const line = make(r);
      if (used + line.length + 1 > BUDGET) break;
      kept.push(line); used += line.length + 1;
    }
    if (kept.length < rows.length) kept.push(end(rows.length - kept.length));
    return kept;
  };
  if (findings.length) {
    const rows = take(findings, MAX_ROWS, (f) => `| ${where(f, ctx)} | ${noteFor(f, ctx)} |`,
      (n) => `| and ${n} more | |`);
    out.push('', '| Where | What |', '| --- | --- |', ...rows);
  }
  const skipped = (material && material.notReviewed) || [];
  if (skipped.length) {
    const label = (n) => {
      const p = pathSpan(n.path, matchers);
      const c = n.commit ? ` in commit \`${shortOf(n.commit)}\`` : '';
      return `- ${p == null ? PRIVATE_PATH : `the path ${p}`}${c}: ${WHY[n.why] || 'not read'}`;
    };
    out.push('', 'Not reviewed:', ...take(skipped, MAX_ROWS, label, (n) => `- and ${n} more`));
  }
}

/**
 * The comment. `privateWordsText` and `privateRulesText` are the two secrets as given, which no credential's note may
 * quote.
 */
function renderComment({ sha, outcome, findings = [], failure = null, partial = false, material = null,
  matchers = [], privateWordsText = '', privateRulesText = '', dependabot = false }) {
  const ctx = { matchers, material, privateWordsText, privateRulesText };
  const out = [MARKER, `**Security review of \`${shortOf(sha)}\`**: ${headline(outcome, {
    count: findings.length, failure, partial })}`];
  addSections(out, findings, ctx);
  // a review that stopped with findings listed gives their advice too, then how to run it again; a PR of Dependabot's
  // held with a change to `.github/` says to read that change; a PR of Dependabot's then says how to test it, whatever
  // the outcome
  const advice = outcome === 'failed' && findings.length ? [ADVICE.findings, ADVICE.failed] : [ADVICE[outcome]];
  if (outcome === 'dependabot' && material && material.touchesGithub) advice.push(ADVICE.held);
  if (dependabot) advice.push(TEST_FIRST);
  for (const text of advice) if (text) out.push('', text);
  return out.join('\n');
}

const PUBLISH_BY_HAND = 'run Publish by hand: with first and checked for the first publish, else with the PR\'s number '
  + 'in allow.';
const CHECK_ADVICE = {
  findings: 'A real one: if it is a key, change it, and remove it through a PR, which the review reads. A false '
    + `alarm: let it stand, and ${PUBLISH_BY_HAND}`,
  'not-reviewed': `Read those files yourself, then ${PUBLISH_BY_HAND}`,
  failed: 'Run it again: Actions, Security review, Run workflow, on main.',
};

function checkHeadline(outcome, { count = 0, failure = null, partial = false } = {}) {
  switch (outcome) {
    case 'nothing': return 'found nothing in what it read.';
    case 'findings': return `${count} ${count === 1 ? 'finding' : 'findings'}; Publish stops at what it read until `
      + 'each is dealt with.';
    case 'not-reviewed': return 'it could not read everything; Publish stops at it until you have read those files.';
    case 'failed': return `${partial ? 'stopped partway' : 'could not run'}: ${failure || 'the check did not finish'}`;
    case 'nothing-to-read': return 'nothing to read: every merge after the public head has a review or a check that '
      + 'passed.';
    default: return 'no result.';
  }
}

/**
 * The summary of a Check main run, Markdown, not a PR comment (no marker). `scope` is 'tree' or 'merges'; `merges`
 * is the merges read, `[{ pr, short }]`. Like the comment, it quotes nothing private.
 */
function renderCheck({ scope, sha, outcome, findings = [], failure = null, partial = false, material = null,
  matchers = [], privateWordsText = '', privateRulesText = '', merges = [] }) {
  const ctx = { matchers, material, privateWordsText, privateRulesText, scope };
  const out = [`**Check main of \`${shortOf(sha)}\`**: ${checkHeadline(outcome, {
    count: findings.length, failure, partial })}`];
  addSections(out, findings, ctx);
  if (scope === 'merges' && merges.length) {
    out.push('', `Merges read: ${merges.map((m) => `#${m.pr} (\`${shortOf(m.short)}\`)`).join(', ')}`);
  }
  const advice = outcome === 'failed' && findings.length ? [CHECK_ADVICE.findings, CHECK_ADVICE.failed]
    : [CHECK_ADVICE[outcome]];
  for (const text of advice) if (text) out.push('', text);
  return out.join('\n');
}

/** The body with the merge note added once; an earlier one is replaced. */
function withMergeNote(body, note) {
  const at = body.search(MERGE_LINE);
  const base = (at < 0 ? body : body.slice(0, at)).replace(/\s+$/, '');
  return `${base}\n\n${MERGE_MARKER}\n${note}`;
}

module.exports = { MARKER, MERGE_MARKER, noteFor, where, headline, renderComment, renderCheck,
  withMergeNote };
