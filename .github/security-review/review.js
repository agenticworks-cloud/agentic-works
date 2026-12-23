'use strict';
// The Review job: reads a PR as git objects, looks for the private words itself, asks the model about the rest, then
// posts one comment and the "Security review" status, and says whether the PR may merge by itself; a PR of
// Dependabot's never may, as nobody has run its tests, and one that changes `.github/` never may. The run's log is
// public once the repo is: it holds counts, sizes, times, token use, the outcome, the OIDC token's claims and an
// error's status and type, never the PR's text, the rules or words, a token, the nonce or an error's message. Why:
// docs/notes/911-repo.security-review.md, "How it decides and reports", "Signing in" and "Decided for the build".
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const { parseWords, wordLines, hasWord } = require('./words');
const { makeGit, collect } = require('./collect');
const { renderComment, headline } = require('./report');
const { buildSystem } = require('./prompt');
const { buildParts } = require('./parts');
const { countTokens, reviewPart, ReviewError, classify, errorForLog, FAILURE_TEXT } = require('./model');
const { makeGitHub, oidcToken, claimsForLog } = require('./github');

const DEADLINE_MS = 25 * 60 * 1000; // the job's own limit is 30 minutes
const SIZE_LIMIT = 1500000;
const DEPENDABOT = 'dependabot[bot]'; // the login of the PRs Dependabot opens
const AT_ONCE = 2;
const USAGE = { input: 'input_tokens', output: 'output_tokens', 'cache read': 'cache_read_input_tokens',
  'cache creation': 'cache_creation_input_tokens' };

const hasOidc = (env) => Boolean(env.oidc && env.oidc.url && env.oidc.requestToken);
const statusOf = (err) => (err && err.name === 'GitHubError' && Number.isInteger(err.status) ? err.status : 'none');

/** The script's own check, exact: a private finding for each place that holds a private word, one per place. */
function wordCheck(material, matchers) {
  const found = (text) => hasWord(matchers, text) || wordLines(matchers, text).length > 0;
  const at = (source, { path: where = null, line = null, commit = null } = {}) =>
    ({ kind: 'private', source, path: where, line, commit, note: '', sure: true });
  const out = material.lines.filter((l) => found(l.text)).map((l) => at('file', l));
  for (const p of new Set([...material.paths, ...material.notReviewed.map((n) => n.path)])) {
    if (found(p)) out.push(at('path', { path: p }));
  }
  for (const c of material.commits) {
    if (found(c.message)) out.push(at('commit_message', { commit: c.short }));
    if ([c.author, c.committer].some((p) => found(p.name) || found(p.email))) {
      out.push(at('commit_author', { commit: c.short }));
    }
  }
  if (found(material.pr.title)) out.push(at('pr_title'));
  if (found(material.pr.branch)) out.push(at('pr_branch'));
  if (found(material.pr.body)) out.push(at('pr_description'));
  return out;
}

/** The findings, one per (kind, source, path, line, commit): the first is kept. */
function onePerPlace(findings) {
  const seen = new Set();
  return findings.filter((f) => {
    const key = JSON.stringify([f.kind, f.source, f.path, f.line, f.commit]);
    return !seen.has(key) && Boolean(seen.add(key));
  });
}

/** `promise`, or a ReviewError('timeout') once `ms` have passed on a real timer, whichever comes first. */
function beforeDeadline(promise, ms) {
  let timer;
  const late = new Promise((resolve, reject) => {
    timer = setTimeout(() => reject(new ReviewError('timeout')), Math.max(0, ms));
  });
  return Promise.race([promise, late]).finally(() => clearTimeout(timer));
}

async function countAll(client, system, parts) {
  let total = 0;
  for (const part of parts) total += Number(await countTokens(client, { system, part }));
  return total;
}

/**
 * Asks about the parts two at a time. After the first error no part starts; at the deadline the run stops and the
 * parts still out are abandoned. What the finished parts found is kept; `error` is set unless every part finished.
 */
async function reviewParts(client, system, parts, timeLeft) {
  const found = [];
  const usage = Object.fromEntries(Object.keys(USAGE).map((name) => [name, 0]));
  let next = 0; let finished = 0; let error = null; let over = false;
  const worker = async () => {
    while (!error && !over && next < parts.length && timeLeft() > 0) {
      const part = parts[next++];
      try {
        const out = await reviewPart(client, { system, part });
        found.push(...out.findings);
        for (const [name, key] of Object.entries(USAGE)) usage[name] += Number(out.usage && out.usage[key]) || 0;
        finished += 1;
      } catch (err) {
        error = error || err;
      }
    }
  };
  try {
    await beforeDeadline(Promise.all(Array.from({ length: AT_ONCE }, worker)), timeLeft());
  } catch (err) {
    over = true;
    error = error || err;
  }
  if (!error && finished < parts.length) error = new ReviewError('timeout');
  return { found: found.slice(), usage: { ...usage }, finished, error };
}

/** Logs the claims of a fresh OIDC token, never the token, so the federation rule can be set up or fixed. */
async function logClaims(env, deps) {
  if (!hasOidc(env)) return;
  try {
    const jwt = await oidcToken({ url: env.oidc.url, requestToken: env.oidc.requestToken, fetch: deps.fetch });
    deps.log(`The claims of GitHub's OIDC token, for the federation rule: ${JSON.stringify(claimsForLog(jwt))}`);
  } catch (err) {
    deps.log(`Couldn't get GitHub's OIDC token to show its claims (status ${statusOf(err)}).`);
  }
}

/**
 * Reviews PR `env.pr` at `env.headSha`; @returns {Promise<{ exitCode: 0 | 1, merge: boolean }>}. Rejects, posting
 * nothing more, with an error outside the review: GitHub's, or git's while reading the PR.
 */
async function runReview(env, deps) {
  const { github, log, now } = deps;
  const deadlineMs = deps.deadlineMs ?? DEADLINE_MS;
  const start = now();
  const timeLeft = () => deadlineMs - (now() - start);
  const quiet = (why) => { log(`Not reviewed: ${why}.`); return { exitCode: 0, merge: false }; };
  const pull = await github.getPull(env.pr);
  const dependabot = pull.author === DEPENDABOT; // its comment says how to test it, whatever the outcome

  async function finish(outcome, { code = null, findings = [], failure = null, partial = false, material = null,
    matchers = [], usage = null, privateWordsText = '', privateRulesText = '' } = {}) {
    const passed = ['nothing', 'held', 'dependabot'].includes(outcome);
    await github.upsertComment(env.pr, renderComment({ sha: env.headSha, outcome, findings, failure, partial, material,
      matchers, privateWordsText, privateRulesText, dependabot }));
    await github.setStatus(env.headSha, passed ? 'success' : 'failure',
      headline(outcome, { count: findings.length, failure, partial }), env.runUrl);
    const used = usage ? `; tokens: ${Object.entries(usage).map(([name, n]) => `${name} ${n}`).join(', ')}` : '';
    log(`Outcome: ${outcome}${code ? ` (${code})` : ''}; findings ${findings.length}; `
      + `seconds ${((now() - start) / 1000).toFixed(1)}${used}.`);
    return { exitCode: passed ? 0 : 1, merge: outcome === 'nothing' };
  }
  const failed = (code, detail, seen = {}) => finish('failed', { ...seen, code, failure: FAILURE_TEXT[code] + detail });
  async function apiFailed(err, seen) {
    const { code } = classify(err);
    log(`The review stopped: ${JSON.stringify(errorForLog(err))}.`);
    if (code === 'sign-in') await logClaims(env, deps);
    return failed(code, '', seen);
  }

  if (pull.state !== 'open') return quiet("the PR isn't open");
  if (pull.draft) return quiet('the PR is a draft');
  if (pull.headSha !== env.headSha) return quiet('the PR has a newer commit, which has its own run');
  if (pull.headRepo !== env.repo) return finish('fork');

  // Only now are the secrets read: a fork's PR never gets this far.
  const words = String(env.privateWords ?? '');
  const rules = String(env.privateRules ?? '');
  const { ruleId, organizationId } = env.federation || {};
  if (!ruleId || !organizationId) await logClaims(env, deps);
  const missing = Object.entries({ PRIVATE_WORDS: !words.trim(), PRIVATE_RULES: !rules.trim(),
    ANTHROPIC_FEDERATION_RULE_ID: !ruleId, ANTHROPIC_ORGANIZATION_ID: !organizationId,
    ACTIONS_ID_TOKEN_REQUEST_URL: !(env.oidc && env.oidc.url),
    ACTIONS_ID_TOKEN_REQUEST_TOKEN: !(env.oidc && env.oidc.requestToken) }).filter(([, gone]) => gone);
  const bad = Number.isInteger(env.sizeLimit) && env.sizeLimit > 0 ? [] : ['SIZE_LIMIT_TOKENS'];
  if (missing.length || bad.length) { // their names, never a value
    if (missing.length) log(`Missing settings: ${missing.map(([name]) => name).join(', ')}.`);
    if (bad.length) log(`Bad settings: ${bad.join(', ')}.`);
    return failed('setup', '');
  }
  const { matchers, badLines } = parseWords(words);
  if (badLines.length) return failed('words', ` (line ${badLines[0]})`);

  const material = collect({ git: deps.git, baseSha: env.baseSha, headSha: env.headSha, pr: pull });
  const own = wordCheck(material, matchers);
  log(`Read the PR: commits ${material.commits.length}, lines ${material.lines.length}, paths `
    + `${material.paths.length}, images ${material.images.length}, not reviewed ${material.notReviewed.length}; `
    + `the word check found ${own.length}.`);
  const seen = { material, matchers, findings: own, privateWordsText: words, privateRulesText: rules };

  const parts = buildParts(material, { nonce: deps.nonce });
  const client = deps.makeClient();
  const system = buildSystem({ rulesText: deps.rulesText, privateRules: rules, privateWordsText: words,
    nonce: deps.nonce });
  let total;
  try {
    total = await beforeDeadline(countAll(client, system, parts), timeLeft());
  } catch (err) {
    return apiFailed(err, seen);
  }
  log(`Parts: ${parts.length}, characters ${parts.reduce((n, p) => n + p.chars, 0)}, tokens in ${total} `
    + `(the limit is ${env.sizeLimit}).`);
  // a total that isn't a number fails closed too
  if (!(total <= env.sizeLimit)) return failed('too-big', ` (${total} tokens in; the limit is ${env.sizeLimit})`, seen);

  const run = await reviewParts(client, system, parts, timeLeft);
  log(`Parts finished: ${run.finished} of ${parts.length}.`);
  const done = { ...seen, findings: onePerPlace([...own, ...run.found]), usage: run.usage };
  if (run.error) return apiFailed(run.error, { ...done, partial: run.finished > 0 });
  // a PR of Dependabot's is held even when nothing is found: nobody has run its tests
  const outcome = done.findings.length ? 'findings' : material.notReviewed.length ? 'not-reviewed'
    : dependabot ? 'dependabot' : material.touchesGithub ? 'held' : 'nothing';
  return finish(outcome, done);
}

/** The SDK's two pieces a client needs, loaded only when one is made: loading review.js loads no SDK. */
function loadSdk() {
  return { Anthropic: require('@anthropic-ai/sdk').Anthropic,
    oidcFederationProvider: require('@anthropic-ai/sdk/lib/credentials/oidc-federation').oidcFederationProvider };
}

/**
 * The Claude API client, signed in with GitHub's OIDC token; each exchange asks GitHub for a fresh one. `sdk` is
 * `{ Anthropic, oidcFederationProvider }`, the SDK's own unless given.
 */
function makeClient(env, { fetch, sdk = loadSdk() }) {
  const { Anthropic, oidcFederationProvider } = sdk;
  return new Anthropic({
    credentials: oidcFederationProvider({
      identityTokenProvider: () => oidcToken({ url: env.oidc.url, requestToken: env.oidc.requestToken, fetch }),
      federationRuleId: env.federation.ruleId, organizationId: env.federation.organizationId,
      workspaceId: env.federation.workspaceId, baseURL: 'https://api.anthropic.com', fetch,
    }),
    logLevel: 'off', // the SDK's warnings can carry an error's text, and the log is public
  });
}

/**
 * SIZE_LIMIT_TOKENS: unset or blank, the fallback; else a whole number above 0, which may be written with `,`, `_` or
 * spaces in it. Anything else is NaN, which runReview fails as setup.
 */
function sizeLimitOf(value, fallback = SIZE_LIMIT) {
  const text = String(value ?? '').trim();
  if (!text) return fallback;
  const digits = text.replace(/[,_\s]/g, '');
  return /^\d+$/.test(digits) && Number(digits) > 0 ? Number(digits) : NaN;
}

const runUrlOf = (e) => `${e.GITHUB_SERVER_URL}/${e.GITHUB_REPOSITORY}/actions/runs/${e.GITHUB_RUN_ID}`;

/** runReview's env, from the workflow step's environment `e`, which it only reads. */
function envFrom(e) {
  return {
    repo: e.GITHUB_REPOSITORY, pr: Number(e.PR), headSha: e.HEAD_SHA, baseSha: e.BASE_SHA,
    privateWords: e.PRIVATE_WORDS, privateRules: e.PRIVATE_RULES, sizeLimit: sizeLimitOf(e.SIZE_LIMIT_TOKENS),
    runUrl: runUrlOf(e),
    federation: { ruleId: e.ANTHROPIC_FEDERATION_RULE_ID, organizationId: e.ANTHROPIC_ORGANIZATION_ID,
      workspaceId: e.ANTHROPIC_WORKSPACE_ID },
    oidc: e.ACTIONS_ID_TOKEN_REQUEST_URL
      ? { url: e.ACTIONS_ID_TOKEN_REQUEST_URL, requestToken: e.ACTIONS_ID_TOKEN_REQUEST_TOKEN } : null,
  };
}

/** An error's name for the log when it is a plain identifier, as a class's is; never its message. */
const nameOf = (err) => (err && typeof err.name === 'string' && /^\w{1,40}$/.test(err.name) ? err.name : 'an error');
/** The log's line for an error outside the review: its name, and a GitHub error's status, never more. */
const stoppedEarly = (err) =>
  `The review stopped early on ${nameOf(err)}${nameOf(err) === 'GitHubError' ? ` (status ${statusOf(err)})` : ''}.`;
const STOPPED = "stopped early on an error; it won't merge by itself.";

/**
 * The workflow step's work, short of ending the process: runs the review from the step's environment `e`, which it
 * only reads, with `fetch`, `log`, `now` and `dir`, the checkout. An error outside the review isn't a review outcome,
 * though what was posted may be part of one: the log gets its name and a GitHub status, and the "Security review"
 * status is set to failure, best effort, so that an earlier run's success on the same commit doesn't stand.
 * @returns {Promise<{ exitCode: 0 | 1, merge: boolean }>}
 */
async function runStep(e, { fetch, log, now, dir }) {
  const github = makeGitHub({ token: e.GITHUB_TOKEN, repo: e.GITHUB_REPOSITORY, fetch });
  try {
    const env = envFrom(e);
    return await runReview(env, {
      github, git: makeGit(dir), fetch, makeClient: () => makeClient(env, { fetch }),
      rulesText: fs.readFileSync(path.join(__dirname, 'rules.md'), 'utf8'),
      nonce: crypto.randomBytes(16).toString('hex'), now, log,
    });
  } catch (err) {
    log(stoppedEarly(err));
    try {
      await github.setStatus(e.HEAD_SHA, 'failure', STOPPED, runUrlOf(e));
    } catch (failed) {
      log(`Couldn't set the status (status ${statusOf(failed)}).`);
    }
    return { exitCode: 1, merge: false };
  }
}

/** The workflow's step: runs it, writes `merge` for the Merge job, ends the process. */
async function main() {
  const e = process.env;
  let result = await runStep(e, { fetch: globalThis.fetch, log: (line) => console.log(line), now: Date.now,
    dir: process.cwd() });
  try {
    if (e.GITHUB_OUTPUT) fs.appendFileSync(e.GITHUB_OUTPUT, `merge=${result.merge}\n`);
  } catch (err) {
    // the job fails without a merge line; the status stays as the review set it
    result = { exitCode: 1, merge: false };
    console.log(stoppedEarly(err));
  }
  process.exitCode = result.exitCode;
  process.exit(); // a model call abandoned at the deadline must not hold the job open
}

module.exports = { runReview, envFrom, makeClient, runStep, main, wordCheck, onePerPlace, countAll, reviewParts,
  beforeDeadline, logClaims, hasOidc, sizeLimitOf };

if (require.main === module) {
  main().catch((err) => {
    console.log(`The review stopped early on ${nameOf(err)}.`);
    process.exit(1);
  });
}
