'use strict';
// Check main: run by hand on the private main, it reads what Publish would put out next: every file of main's head
// before the first publish, else the merges after the public head that have neither a passing review nor a passing
// "Main check". TruffleHog, the private words and the model read it as they read a PR; the result is the run's
// summary and the status "Main check", which Publish's gate reads. The run's log is public once the repo is: it holds
// counts, short SHAs, sizes, times, token use and the outcome, never a path, a title, a file's content, a private word
// or rule, a token, or anything TruffleHog printed beyond a count. Why: docs/notes/910-repo.going-public.md, "Checking
// main" and "Decided for the build".
const crypto = require('crypto');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFileSync } = require('child_process');
const { parseWords } = require('./words');
const { collectTree, collectMerges } = require('./collect');
const { renderCheck } = require('./report');
const { buildSystem } = require('./prompt');
const { buildParts } = require('./parts');
const { classify, errorForLog, FAILURE_TEXT } = require('./model');
const { makeGitHub } = require('./github');
const { wordCheck, onePerPlace, countAll, reviewParts, beforeDeadline, logClaims, makeClient,
  sizeLimitOf } = require('./review');
const { makeGit } = require('../publish/git');
const { makeApi } = require('../publish/github');
const { treeOf, firstParents, findPlace, titleOf } = require('../publish/history');
const { CHECK_CONTEXT, checkDescription, gateOf } = require('../publish/gate');

const DEADLINE_MS = 170 * 60 * 1000; // the job's own limit is 180 minutes
const SIZE_LIMIT = 6000000;
const TRUFFLEHOG_IMAGE = 'ghcr.io/trufflesecurity/trufflehog:3.100.1';
const FILE_MODES = ['100644', '100755'];
const NOBODY = { name: '', email: '' }; // a merge's author isn't read: its title is

const CHECK_TEXT = { ...FAILURE_TEXT, 'too-big': 'what it reads is over the size limit',
  timeout: 'the check ran out of time', trufflehog: "TruffleHog didn't run",
  'no-place': "the public main's files match no commit of this main" };

// ---- what TruffleHog reads, and what it says

/** A git -z field's name as text, or null when its bytes aren't UTF-8 (such a name can't be written back). */
function utf8(name) {
  const bytes = Buffer.from(name, 'latin1'); const text = bytes.toString();
  return Buffer.from(text).equals(bytes) ? text : null;
}

/** The components of a repo path that may be written under a folder: no empty, `.` or `..` one, never absolute. */
function safeParts(name) {
  const text = utf8(name);
  if (text === null || text.startsWith('/')) return null;
  const parts = text.split('/');
  return parts.every((p) => p !== '' && p !== '.' && p !== '..') ? parts : null;
}

/** `git ls-tree -r -z rev` as a Map from a path (git's bytes as latin1) to its mode and blob. */
function blobsOf(git, rev) {
  const out = new Map();
  for (const record of git(['ls-tree', '-r', '-z', rev], { buffer: true }).toString('latin1').split('\0')) {
    const tab = record.indexOf('\t');
    if (tab < 0) continue;
    const [mode, , blob] = record.slice(0, tab).split(' ');
    out.set(record.slice(tab + 1), { mode, blob });
  }
  return out;
}

/**
 * Writes the files TruffleHog is to read under `dir`, never outside it. 'tree': every file of `sha`, at its own path.
 * 'merges': each of `merges` ([{ sha }]), the files it adds or changes as of the merge, under `<dir>/<short SHA>/`.
 * Only regular files (modes 100644 and 100755); a path that is absolute or has an empty, `.` or `..` component, and a
 * name that isn't UTF-8, are left out.
 */
function exportFiles(git, { scope, sha, merges = [], dir }) {
  const write = (root, rev, names) => {
    const blobs = blobsOf(git, rev);
    for (const name of names) {
      const entry = blobs.get(name); const parts = safeParts(name);
      if (!entry || !parts || !FILE_MODES.includes(entry.mode)) continue;
      const file = path.join(root, ...parts);
      fs.mkdirSync(path.dirname(file), { recursive: true });
      fs.writeFileSync(file, git(['cat-file', 'blob', entry.blob], { buffer: true }));
    }
  };
  if (scope === 'tree') return write(dir, sha, [...blobsOf(git, sha).keys()]);
  for (const merge of merges) {
    const names = git(['diff', '-M', '--name-only', '-z', '--diff-filter=d', `${merge.sha}^1`, merge.sha],
      { buffer: true }).toString('latin1').split('\0').slice(0, -1);
    write(path.join(dir, merge.sha.slice(0, 7)), merge.sha, names);
  }
}

/**
 * TruffleHog over `dir`, in its image, read-only; @returns its stdout. A failure throws an error that says only the
 * exit status: what TruffleHog printed may hold what it found.
 */
function runTruffleHog(dir) {
  try {
    return execFileSync('docker', ['run', '--rm', '-v', `${dir}:/scan:ro`, TRUFFLEHOG_IMAGE, 'filesystem', '/scan',
      '--results=verified,unknown', '--json', '--no-update'],
    { maxBuffer: 1 << 30, stdio: ['ignore', 'pipe', 'pipe'] }).toString();
  } catch (err) {
    throw new Error(`docker run failed (exit ${err.status})`);
  }
}

/**
 * TruffleHog's JSON lines as findings. Only the file, the line and the detector's name are kept, never the secret
 * (Raw, RawV2, Redacted, ExtraData); a line that isn't a result is passed over. In 'merges' the first folder of the
 * path is the merge's short SHA, its commit.
 */
function parseTruffleHog(output, { scope }) {
  const found = [];
  for (const text of String(output).split('\n')) {
    let result;
    try { result = JSON.parse(text); } catch { continue; }
    const file = result && result.SourceMetadata && result.SourceMetadata.Data
      && result.SourceMetadata.Data.Filesystem && result.SourceMetadata.Data.Filesystem.file;
    if (typeof file !== 'string' || !file.startsWith('/scan/')) continue;
    let where = file.slice('/scan/'.length); let commit = null;
    if (scope === 'merges') {
      const slash = where.indexOf('/');
      if (slash < 1) continue;
      commit = where.slice(0, slash); where = where.slice(slash + 1);
    }
    const line = result.SourceMetadata.Data.Filesystem.line;
    const detector = /^[\w .-]{1,40}$/.test(result.DetectorName) ? result.DetectorName : 'unknown detector';
    found.push({ kind: 'credential', source: 'file', path: where, line: Number.isInteger(line) ? line : null, commit,
      note: `TruffleHog: ${detector}, ${result.Verified === true ? 'verified' : 'not verified'}`, sure: true });
  }
  return found;
}

// ---- the run

/**
 * Checks main at `env.headSha`; @returns {Promise<{ exitCode: 0 | 1 }>}. Rejects, setting no status, with an error
 * outside the check: git's, GitHub's.
 */
async function runCheck(env, deps) {
  const { github, api, git, log, now } = deps;
  const deadlineMs = deps.deadlineMs ?? DEADLINE_MS;
  const start = now();
  const timeLeft = () => deadlineMs - (now() - start);
  const words = String(env.privateWords ?? '');
  const rules = String(env.privateRules ?? '');
  let scope = 'tree';
  let merges = []; // the merges to read: { sha, short, pr, title }

  async function finish(outcome, { code = null, findings = [], failure = null, partial = false, material = null,
    matchers = [], usage = null } = {}) {
    deps.summary(renderCheck({ scope, sha: env.headSha, outcome, findings, failure, partial, material, matchers,
      privateWordsText: words, privateRulesText: rules, merges: merges.map(({ pr, short }) => ({ pr, short })) }));
    if (['nothing', 'findings', 'not-reviewed'].includes(outcome)) await setStatuses(findings, material);
    const used = usage ? `; tokens: ${Object.entries(usage).map(([name, n]) => `${name} ${n}`).join(', ')}` : '';
    log(`Outcome: ${outcome}${code ? ` (${code})` : ''}; findings ${findings.length}; `
      + `seconds ${((now() - start) / 1000).toFixed(1)}${used}.`);
    return { exitCode: outcome === 'nothing' || outcome === 'nothing-to-read' ? 0 : 1 };
  }

  // Main check on main's head ('tree'), or on each merge read: its findings, and those tied to no merge read.
  async function setStatuses(findings, material) {
    const post = (sha, kind, count, notRead) => github.setStatus(sha, count === 0 && notRead === 0 ? 'success'
      : 'failure', checkDescription(kind, { findings: count, notRead }), env.runUrl, CHECK_CONTEXT);
    if (scope === 'tree') return post(env.headSha, 'tree', findings.length, material.notReviewed.length);
    const read = new Set(merges.map((m) => m.short));
    for (const { sha, short } of merges) {
      const own = findings.filter((f) => f.commit === short || !read.has(f.commit)).length;
      await post(sha, 'merge', own, material.notReviewed.filter((n) => n.commit === short).length);
    }
    return undefined;
  }

  const failed = (code, detail, seen = {}) => finish('failed', { ...seen, code, failure: CHECK_TEXT[code] + detail });
  async function apiFailed(err, seen) {
    const { code } = classify(err);
    log(`The check stopped: ${JSON.stringify(errorForLog(err))}.`);
    if (code === 'sign-in') await logClaims(env, deps);
    return failed(code, '', seen);
  }

  // The settings first, before any git or network call.
  const { ruleId, organizationId } = env.federation || {};
  const missing = Object.entries({ HEAD_SHA: !env.headSha, PRIVATE_WORDS: !words.trim(), PRIVATE_RULES: !rules.trim(),
    ANTHROPIC_FEDERATION_RULE_ID: !ruleId, ANTHROPIC_ORGANIZATION_ID: !organizationId,
    ACTIONS_ID_TOKEN_REQUEST_URL: !(env.oidc && env.oidc.url),
    ACTIONS_ID_TOKEN_REQUEST_TOKEN: !(env.oidc && env.oidc.requestToken) }).filter(([, gone]) => gone)
    .map(([name]) => name);
  const bad = Number.isInteger(env.sizeLimit) && env.sizeLimit > 0 ? [] : ['CHECK_SIZE_LIMIT_TOKENS'];
  if (missing.length || bad.length) { // their names, never a value
    if (missing.length) log(`Missing settings: ${missing.join(', ')}.`);
    if (bad.length) log(`Bad settings: ${bad.join(', ')}.`);
    const said = [missing.length ? `missing settings: ${missing.join(', ')}` : '',
      bad.length ? `bad settings: ${bad.join(', ')}` : ''].filter(Boolean).join('; ');
    return finish('failed', { code: 'setup', failure: said });
  }
  const { matchers, badLines } = parseWords(words);
  if (badLines.length) return failed('words', ` (line ${badLines[0]})`);

  // What to read: every file, while the public repo is empty; else the merges after its head that nothing has passed.
  if (git(['ls-remote', env.publicUrl, 'refs/heads/main']).trim() === '') {
    log('The public repo is empty: reading every file of main.');
  } else {
    git(['fetch', '--no-tags', '--quiet', env.publicUrl, '+refs/heads/main:refs/remotes/public/main']);
    const place = findPlace(git, env.headSha, treeOf(git, 'refs/remotes/public/main'));
    if (!place) return failed('no-place', '', { matchers });
    scope = 'merges';
    const after = firstParents(git, env.headSha, place);
    for (const c of after) {
      const named = c.parents.length === 2 ? titleOf(c.message) : null;
      if (!named || c.tree === treeOf(git, c.parents[0])) continue;
      const gate = await gateOf(c, { pr: named.pr, allow: [], statusOf: (sha, context) => api.statusOf(sha, context) });
      if (gate) continue;
      merges.push({ sha: c.sha, short: c.short, pr: named.pr, title: named.title });
    }
    log(`Merges after the public head: ${after.length}; to read: ${merges.length}.`);
    if (!merges.length) return finish('nothing-to-read', { matchers });
  }

  // TruffleHog, over the files as plain files in a folder of their own.
  let output = null;
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'check-main-'));
  try {
    exportFiles(git, { scope, sha: env.headSha, merges, dir });
    try { output = deps.trufflehog(dir); } catch { output = null; }
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
  if (output === null) {
    log("TruffleHog didn't run.");
    return failed('trufflehog', '', { matchers });
  }
  const scanned = parseTruffleHog(output, { scope });

  const material = scope === 'tree' ? collectTree({ git, sha: env.headSha })
    : collectMerges({ git, merges: merges.map(({ sha, title }) => ({ sha, title })) });
  const own = wordCheck({ ...material, commits: material.commits.map((c) => ({ ...c, author: NOBODY,
    committer: NOBODY })) }, matchers);
  log(`Read ${scope === 'tree' ? 'every file' : `${merges.length} merges`}: lines ${material.lines.length}, paths `
    + `${material.paths.length}, images ${material.images.length}, not reviewed ${material.notReviewed.length}; `
    + `TruffleHog found ${scanned.length}; the word check found ${own.length}.`);
  const seen = { material, matchers, findings: onePerPlace([...scanned, ...own]) };

  const parts = buildParts(material, { nonce: deps.nonce });
  const client = deps.makeClient();
  const system = buildSystem({ rulesText: deps.rulesText, privateRules: rules, privateWordsText: words,
    nonce: deps.nonce, scope });
  let total;
  try {
    total = await beforeDeadline(countAll(client, system, parts), timeLeft());
  } catch (err) {
    return apiFailed(err, seen);
  }
  log(`Parts: ${parts.length}, characters ${parts.reduce((n, p) => n + p.chars, 0)}, tokens in ${total} `
    + `(the limit is ${env.sizeLimit}).`);
  // a total that isn't a number fails closed too
  if (!(total <= env.sizeLimit)) {
    return failed('too-big', ` (${total} tokens in; the limit is ${env.sizeLimit})`, seen);
  }

  const run = await reviewParts(client, system, parts, timeLeft);
  log(`Parts finished: ${run.finished} of ${parts.length}.`);
  const done = { ...seen, findings: onePerPlace([...scanned, ...own, ...run.found]), usage: run.usage };
  if (run.error) return apiFailed(run.error, { ...done, partial: run.finished > 0 });
  const outcome = done.findings.length ? 'findings' : material.notReviewed.length ? 'not-reviewed' : 'nothing';
  return finish(outcome, done);
}

const runUrlOf = (e) => `${e.GITHUB_SERVER_URL}/${e.GITHUB_REPOSITORY}/actions/runs/${e.GITHUB_RUN_ID}`;

/** runCheck's env, from the workflow step's environment `e`, which it only reads. */
function envFrom(e) {
  return {
    repo: e.GITHUB_REPOSITORY, headSha: e.HEAD_SHA, publicUrl: `${e.GITHUB_SERVER_URL}/${e.PUBLIC_REPO}.git`,
    privateWords: e.PRIVATE_WORDS, privateRules: e.PRIVATE_RULES,
    sizeLimit: sizeLimitOf(e.CHECK_SIZE_LIMIT_TOKENS, SIZE_LIMIT), runUrl: runUrlOf(e),
    federation: { ruleId: e.ANTHROPIC_FEDERATION_RULE_ID, organizationId: e.ANTHROPIC_ORGANIZATION_ID,
      workspaceId: e.ANTHROPIC_WORKSPACE_ID },
    oidc: e.ACTIONS_ID_TOKEN_REQUEST_URL
      ? { url: e.ACTIONS_ID_TOKEN_REQUEST_URL, requestToken: e.ACTIONS_ID_TOKEN_REQUEST_TOKEN } : null,
  };
}

/** An error's name for the log when it is a plain identifier, as a class's is; never its message. */
const nameOf = (err) => (err && typeof err.name === 'string' && /^\w{1,40}$/.test(err.name) ? err.name : 'an error');
const stoppedEarly = (err) => {
  const status = err && err.name === 'GitHubError' && Number.isInteger(err.status) ? err.status : 'none';
  return `The check stopped early on ${nameOf(err)}${nameOf(err) === 'GitHubError' ? ` (status ${status})` : ''}.`;
};

/**
 * The workflow step's work, short of ending the process: runs the check from the step's environment `e`, which it
 * only reads, with `fetch`, `log`, `now`, `dir` (the checkout) and `summary`. An error outside the check logs its
 * name and a GitHub status, sets no status, and fails the run.
 * @returns {Promise<{ exitCode: 0 | 1 }>}
 */
async function runStep(e, { fetch, log, now, dir, summary }) {
  try {
    const env = envFrom(e);
    return await runCheck(env, {
      github: makeGitHub({ token: e.GITHUB_TOKEN, repo: e.GITHUB_REPOSITORY, fetch }),
      api: makeApi({ token: e.GITHUB_TOKEN, repo: e.GITHUB_REPOSITORY, fetch }),
      git: makeGit(dir), fetch, trufflehog: runTruffleHog, makeClient: () => makeClient(env, { fetch }),
      rulesText: fs.readFileSync(path.join(__dirname, 'rules.md'), 'utf8'),
      nonce: crypto.randomBytes(16).toString('hex'), now, log, summary,
    });
  } catch (err) {
    log(stoppedEarly(err));
    return { exitCode: 1 };
  }
}

/** The workflow's step: runs it, appends the summary to the run's, ends the process. */
async function main() {
  const e = process.env;
  const summary = (markdown) => {
    if (e.GITHUB_STEP_SUMMARY) fs.appendFileSync(e.GITHUB_STEP_SUMMARY, `${markdown}\n`);
  };
  const result = await runStep(e, { fetch: globalThis.fetch, log: (line) => console.log(line), now: Date.now,
    dir: process.cwd(), summary });
  process.exitCode = result.exitCode;
  process.exit(); // a model call abandoned at the deadline must not hold the job open
}

module.exports = { runCheck, envFrom, runStep, main, exportFiles, runTruffleHog, parseTruffleHog };

if (require.main === module) {
  main().catch((err) => {
    console.log(`The check stopped early on ${nameOf(err)}.`);
    process.exit(1);
  });
}
