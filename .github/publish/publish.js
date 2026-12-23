'use strict';
// Publish: copies each merge of the private main whose review passed to the public repo's main as one commit under the
// PR's title, pushed with the GitHub App's token. A run reads the private main's first-parent line after the commit
// whose files the public head holds, stops at the first merge that may not go out, and pushes each commit alone, never
// forced. A token reaches git only in one call's environment (authEnv). The log holds counts and short ids; the
// summary, which Sean reads, holds PR numbers, short ids and fixed words, never a title, a file's content or a key.
// Why: docs/notes/910-repo.going-public.md, "Publishing" and "Decided for the build".
// Given the site repo, the run then puts each merge's site/ there as one commit, up to the commit of main the public
// head stands at and no further, with the site's own token: docs/notes/930-site.through-review.md, "The shape".
const fs = require('fs');
const { makeGit, authEnv, GitError } = require('./git');
const { treeOf, firstParents, findPlace, titleOf, subtreeOf, findSubtreePlace } = require('./history');
const { CHECK_CONTEXT, gateOf, readsEveryFile } = require('./gate');
const { makeApi } = require('./github');
const { GitHubError } = require('../security-review/github');
const { copyTagsAndReleases } = require('./releases');

const RECENT = 50;
const PRIVATE_MAIN = 'refs/remotes/private/main';
const PRIVATE_MAIN_NOW = 'refs/remotes/private/main-now';   // main fetched again by the site target: furtherOnMain
const PUBLIC_MAIN = 'refs/remotes/public/main';
const SITE_MAIN = 'refs/remotes/site/main';
const SITE = 'site';
const NO_RELEASES = async () => ({ lines: [], failed: false });

/** Every run of digits in `text`, as numbers: '#12, 15' gives [12, 15]. */
const parseAllow = (text) => (String(text || '').match(/\d+/g) || []).map(Number);

function envFrom(e) {
  return {
    privateUrl: `${e.GITHUB_SERVER_URL}/${e.GITHUB_REPOSITORY}.git`,
    publicUrl: `${e.GITHUB_SERVER_URL}/${e.PUBLIC_REPO}.git`,
    privateToken: e.GITHUB_TOKEN, publicToken: e.PUBLIC_TOKEN, appSlug: e.APP_SLUG,
    byHand: e.GITHUB_EVENT_NAME === 'workflow_dispatch', allow: parseAllow(e.ALLOW),
    first: e.FIRST === 'true', checked: e.CHECKED === 'true', asOneCommit: e.AS_ONE_COMMIT === 'true',
    // only when given: a run without SITE_REPO is the code target alone (note 930, "Decided for the build")
    ...(e.SITE_REPO ? { siteUrl: `${e.GITHUB_SERVER_URL}/${e.SITE_REPO}.git`, siteToken: e.SITE_TOKEN } : {}),
  };
}

/**
 * Why a push was refused, from git's stderr: the first kind that fits, in this order. `places` are the `<file>:<line>`
 * of a push-protection refusal, never the value found.
 */
function whyRefused(stderr) {
  const text = String(stderr || '');
  if (text.includes('GITHUB PUSH PROTECTION')) {
    const places = [];
    for (const line of text.split('\n')) {
      const m = /path: (.+:\d+)\s*$/.exec(line);
      if (m && !places.includes(m[1])) places.push(m[1]);
    }
    return { kind: 'secret', places };
  }
  const kind = (() => {
    if (text.includes(' without `workflows` permission')) return 'workflows';
    if (text.includes('GH013')) return 'rules';
    // a status only in git's own words ("The requested URL returned error: 403"): every refusal also prints the
    // pushed commit's 40-character hash, which holds "401" or "403" about one time in fifty
    if (['Authentication failed', 'Invalid username or token', 'Permission to'].some((s) => text.includes(s))
      || /error: 40[13]\b/.test(text)) return 'token';
    if (text.includes('[rejected]') && (text.includes('non-fast-forward') || text.includes('fetch first'))) {
      return 'behind';
    }
    return 'other';
  })();
  return { kind, places: [] };
}

/** What may be said of an error: its message when it is one of ours (which never holds a token), else its name. */
const describe = (err) => (err instanceof GitError || err instanceof GitHubError ? err.message
  : err.name || 'an error');

/** The words for each kind of refusal, by the repo pushed to: the public code repo has two rulesets, the site one. */
const ONE_STOP = {
  workflows: () => 'the App lacks the Workflows permission.',
  rules: (repo) => `${repo}'s rules refused it: is the App on `
    + `${repo === 'the site repo' ? "its ruleset's bypass list" : "both rulesets' bypass lists"}?`,
  token: (repo) => `the App's token was refused: check its key, and that it is installed on ${repo}.`,
};

/** The words for a refused push to `repo`: `refusal` is whyRefused's answer, `code` git's exit code. */
function refusalText({ kind, places }, code, repo = 'the public repo') {
  if (kind === 'secret') {
    const at = places.length ? ` at ${places.map((p) => `\`${p}\``).join(', ')}` : '';
    return `push protection found what looks like a key${at}. If it is a key, change it; then remove it through a PR, `
      + 'and run Publish by hand with as-one-commit.';
  }
  return ONE_STOP[kind] ? ONE_STOP[kind](repo) : `the push was refused (git exit ${code}).`;
}

/**
 * Whether a first-parent commit of main is a PR's merge: two parents, a title in its message, and GitHub saying that
 * PR merged as this commit. Returns { pr, title } or null.
 */
async function prMergeOf(commit, privateApi) {
  const named = commit.parents.length === 2 ? titleOf(commit.message) : null;
  if (!named) return null;
  const pull = await privateApi.getPull(named.pr);
  return pull.merged && pull.mergeCommitSha === commit.sha ? named : null;
}

/**
 * Goes through `commits`, oldest first, from a public head whose files are `tree`. Returns the merges that go out (a
 * commit's worth each: pr, title, tree, time, short) and, when one stops the run, the paragraph saying why.
 */
async function goThrough(commits, tree, { env, deps }) {
  const plan = [];
  let current = tree;
  for (const c of commits) {
    try {
      const named = await prMergeOf(c, deps.privateApi);
      if (!named) return { plan, stop: `\`${c.short}\` isn't a PR's merge: main's rules were changed.` };
      if (c.tree === current) continue;
      const gate = await gateOf(c, { pr: named.pr, allow: env.allow, statusOf: deps.privateApi.statusOf });
      if (!gate) {
        return { plan, stop: `The review didn't pass on #${named.pr} (\`${c.short}\`). Run Check main (Actions, `
          + 'Security review, Run workflow, on main), which reads it; or, once you have read it, run Publish by hand '
          + `with ${named.pr} in allow.` };
      }
      plan.push({ pr: named.pr, title: named.title, tree: c.tree, time: c.time, short: c.short });
      current = c.tree;
    } catch (err) {
      return { plan, stop: `Publish stopped at \`${c.short}\`: ${describe(err)}.` };
    }
  }
  return { plan, stop: null };
}

/**
 * The newest of main's last RECENT first-parent commits whose "Main check" read every file: { commit, status }, or
 * null.
 */
async function newestRead(git, privateApi) {
  const recent = firstParents(git, PRIVATE_MAIN).slice(-RECENT).reverse();
  for (const commit of recent) {
    const status = await privateApi.statusOf(commit.sha, CHECK_CONTEXT);
    if (status && readsEveryFile(status.description)) return { commit, status };
  }
  return null;
}

/** One pass of the run, from the fetch. Sets `run.stop`, `run.items`, `run.head`; returns 'again' to start over. */
async function pass(run) {
  const { env, deps } = run;
  const { git, log } = deps;
  git(['fetch', env.privateUrl, `+refs/heads/main:${PRIVATE_MAIN}`, '+refs/tags/*:refs/tags/*'],
    { env: authEnv(env.privateToken) });
  const publicAuth = authEnv(env.publicToken);
  const there = git(['ls-remote', '--heads', env.publicUrl, 'main'], { env: publicAuth }).trim();

  if (!there) {
    log('The public repo is empty.');
    return emptyPass(run);
  }
  git(['fetch', env.publicUrl, `+refs/heads/main:${PUBLIC_MAIN}`], { env: publicAuth });
  run.head = git(['rev-parse', PUBLIC_MAIN]).trim();
  if (env.first) {
    run.stop = "The public repo isn't empty; first is for the first publish.";
    return null;
  }
  const publicTree = treeOf(git, PUBLIC_MAIN);
  const place = findPlace(git, PRIVATE_MAIN, publicTree);
  if (!place) {
    run.head = null;
    run.stop = "The public head's files match no commit of main: its rules were got round, or its history rewritten "
      + "without a commit of main's files at its head. Nothing goes out.";
    return null;
  }
  const commits = firstParents(git, PRIVATE_MAIN, place);
  log(`Main is ${commits.length} first-parent ${commits.length === 1 ? 'commit' : 'commits'} past the public head.`);
  const { plan, stop } = await goThrough(commits, publicTree, run);
  log(`${plan.length} of them would go out.`);
  run.stop = stop;
  if (env.asOneCommit) {
    if (stop || plan.length === 0) return null;
    const last = plan[plan.length - 1];
    const label = `Update, with ${plan.map((p) => `#${p.pr}`).join(', ')}`;
    return publish(run, codeTarget(run),
      [{ label, stopLabel: 'the update', message: 'Update', tree: last.tree, time: last.time }]);
  }
  return publish(run, codeTarget(run), plan.map((p) => ({ label: `#${p.pr}`, stopLabel: `#${p.pr} (\`${p.short}\`)`,
    message: p.title, tree: p.tree, time: p.time })));
}

/** The pass over an empty public repo: nothing by itself; with `first`, main's files as one commit. */
async function emptyPass(run) {
  const { env, deps } = run;
  const { git } = deps;
  if (!env.first) {
    run.emptyNote = 'The public repo is empty. Its first publish is by hand: Actions, Publish, Run workflow, '
      + 'with first.';
    run.stop = env.byHand ? run.emptyNote : null;
    run.items = [];
    return null;
  }
  const read = await newestRead(git, deps.privateApi);
  if (!read) {
    run.stop = "Check main hasn't read every file of a recent commit of main: run it first (Actions, Security review, "
      + 'Run workflow, on main).';
    return null;
  }
  if (read.status.state === 'failure' && !env.checked) {
    run.stop = `Check main found something in \`${read.commit.short}\`: deal with each finding, then run first with `
      + 'checked.';
    return null;
  }
  const commits = firstParents(git, PRIVATE_MAIN, read.commit.sha);
  deps.log(`Main is ${commits.length} first-parent ${commits.length === 1 ? 'commit' : 'commits'} past the one read.`);
  const { stop } = await goThrough(commits, null, run);
  run.stop = stop;
  if (stop) return null;
  const head = commits.length ? commits[commits.length - 1] : read.commit;
  return publish(run, codeTarget(run), [{ label: 'First public version', stopLabel: 'the first public version',
    message: 'First public version', tree: head.tree, time: head.time }]);
}

/**
 * Where publish pushes, and what it keeps: `state` holds the target's head, items, stop and restarts (the run itself
 * for the code repo, run.site for the site repo), so a refusal on one target never stops or restarts the other.
 */
const codeTarget = (run) => ({ url: run.env.publicUrl, token: run.env.publicToken, repo: 'the public repo',
  state: run, stopped: 'Stopped at', twice: 'Another run pushed at the same time, twice: run Publish again.' });
const siteTarget = (run) => ({ url: run.env.siteUrl, token: run.env.siteToken, repo: 'the site repo',
  state: run.site, stopped: 'The site stopped at',
  twice: 'The site stopped: another run pushed to the site repo at the same time, twice: run Publish again.' });

/** Makes and pushes each commit alone, in order, on the target's head; a refusal stops it (or starts it over). */
async function publish(run, target, commits) {
  const { env, deps } = run;
  const { git, log } = deps;
  const { state } = target;
  if (commits.length === 0) return null;
  const bot = await deps.publicApi.botUser(env.appSlug);
  for (const c of commits) {
    const sha = git(['commit-tree', c.tree, ...(state.head ? ['-p', state.head] : [])], {
      input: `${c.message}\n`,
      env: { GIT_AUTHOR_NAME: bot.name, GIT_AUTHOR_EMAIL: bot.email, GIT_COMMITTER_NAME: bot.name,
        GIT_COMMITTER_EMAIL: bot.email, GIT_AUTHOR_DATE: `@${c.time} +0000` },
    }).trim();
    try {
      git(['push', target.url, `${sha}:refs/heads/main`], { env: authEnv(target.token) });
    } catch (err) {
      if (!(err instanceof GitError)) throw err;
      const why = whyRefused(err.stderr);
      log(`The push of ${sha.slice(0, 7)} was refused (${why.kind}).`);
      if (why.kind === 'behind') {
        if (state.restarts++ === 0) return 'again';
        state.stop = target.twice;
      } else {
        state.stop = `${target.stopped} ${c.stopLabel}: ${refusalText(why, err.code, target.repo)}`;
      }
      return null;
    }
    state.head = sha;
    state.items.push(`- ${c.label} → \`${sha.slice(0, 7)}\``);
    log(`Pushed ${sha.slice(0, 7)}.`);
  }
  return null;
}

/**
 * Whether the site's files `headTree` are a site/ of main past this run's end: another run (the by-hand queue and the
 * automatic one can run at once) pushed code and site further while this one was between its two targets. Main is
 * fetched again, into a ref of its own, since that run's merge may be newer than this run's fetch; the releases still
 * read the main the code target saw. Note 930, "Built".
 */
function furtherOnMain(run, headTree) {
  const { env, deps: { git } } = run;
  git(['fetch', env.privateUrl, `+refs/heads/main:${PRIVATE_MAIN_NOW}`], { env: authEnv(env.privateToken) });
  return findSubtreePlace(git, PRIVATE_MAIN_NOW, SITE, headTree) !== null;
}

/**
 * One pass of the site target, from its fetch. It follows the code repo (note 930, "The shape"): its end is the commit
 * of main whose files the public head holds after the code target's pushes, everything up to which already passed the
 * gate; its place is the newest commit at or before the end whose site/ is the site head's files. Each first-parent
 * merge between them whose site/ differs from the last becomes one commit. Sets run.site; returns 'again' to start it
 * over.
 */
async function sitePass(run) {
  const { env, deps } = run;
  const { git, log } = deps;
  const site = run.site;
  // no public head (an empty code repo, or one matching no commit of main): the code target has said why
  const end = run.head ? findPlace(git, PRIVATE_MAIN, treeOf(git, run.head)) : null;
  if (!end) return null;
  site.ran = true;
  // read at the end, not main's head: a site/ that is in main but not yet out is not in the site's reach either
  if (!subtreeOf(git, end, SITE)) {
    site.note = 'The site: no site/ in main yet.';
    return null;
  }
  const siteAuth = authEnv(env.siteToken);
  if (!git(['ls-remote', '--heads', env.siteUrl, 'main'], { env: siteAuth }).trim()) {
    site.stop = 'The site repo is empty: nothing goes out.';
    return null;
  }
  git(['fetch', env.siteUrl, `+refs/heads/main:${SITE_MAIN}`], { env: siteAuth });
  site.head = git(['rev-parse', SITE_MAIN]).trim();
  const headTree = treeOf(git, SITE_MAIN);
  const place = findSubtreePlace(git, end, SITE, headTree);
  if (!place && furtherOnMain(run, headTree)) {
    site.note = 'The site: another run got further; nothing to do.';
    return null;
  }
  if (!place) {
    site.stop = "The site's files match no commit of main: its rules were got round, or its history rewritten "
      + "without a commit of main's site/ at its head. Nothing goes out.";
    return null;
  }
  const commits = firstParents(git, end, place);
  log(`The site: ${commits.length} first-parent ${commits.length === 1 ? 'commit' : 'commits'} past its place.`);
  const plan = [];
  let current = headTree;
  for (const c of commits) {
    const tree = subtreeOf(git, c.sha, SITE);
    if (!tree || tree === current) continue;   // a merge without site/, or one that left it as it was
    const named = await prMergeOf(c, deps.privateApi);
    if (!named) {
      site.stop = `The site stopped at \`${c.short}\`: it isn't a PR's merge.`;
      break;
    }
    plan.push({ pr: named.pr, title: named.title, tree, time: c.time, short: c.short });
    current = tree;
  }
  log(`The site: ${plan.length} of them would go out.`);
  if (site.stop) return null;
  if (env.asOneCommit) {
    if (plan.length === 0) return null;
    const last = plan[plan.length - 1];
    const label = `Update, with ${plan.map((p) => `#${p.pr}`).join(', ')}`;
    return publish(run, siteTarget(run),
      [{ label, stopLabel: 'the update', message: 'Update', tree: last.tree, time: last.time }]);
  }
  return publish(run, siteTarget(run), plan.map((p) => ({ label: `#${p.pr}`, stopLabel: `#${p.pr} (\`${p.short}\`)`,
    message: p.title, tree: p.tree, time: p.time })));
}

/** The site's block of the summary, or null when the site target didn't run. */
function siteSummaryOf(site) {
  if (site.note) return site.note;
  if (!site.ran) return null;
  const n = site.items.length;
  const blocks = [n ? [`The site: Published ${n} ${n === 1 ? 'commit' : 'commits'}:`, ...site.items].join('\n')
    : 'The site: nothing new.'];
  if (site.stop) blocks.push(site.stop);
  return blocks.join('\n\n');
}

/**
 * The summary's markdown: the published commits (or none), the stop's paragraph, what the releases said, then the
 * site's block.
 */
function summaryOf(run, releaseLines) {
  const blocks = [];
  if (run.emptyNote && !run.items.length) {
    blocks.push(run.emptyNote);
  } else {
    const n = run.items.length;
    blocks.push(n ? [`Published ${n} ${n === 1 ? 'commit' : 'commits'}:`, ...run.items].join('\n') : 'Nothing new.');
    if (run.stop) blocks.push(run.stop);
  }
  if (releaseLines.length) blocks.push(releaseLines.join('\n'));
  const site = siteSummaryOf(run.site);
  if (site) blocks.push(site);
  return blocks.join('\n\n');
}

/**
 * Runs Publish. `deps.releases({ git, env, privateApi, publicApi, publicHead })` is called after the commits, also
 * after a stop; it answers { lines, failed }. With `env.siteUrl`, the site target runs after the code target; either
 * one stopping makes the exit code 1.
 * @returns {Promise<{ exitCode: 0 | 1 }>}
 */
async function runPublish(env, deps) {
  const releases = deps.releases || NO_RELEASES;
  const run = { env, deps, items: [], stop: null, head: null, emptyNote: null, restarts: 0,
    site: { items: [], stop: null, head: null, note: null, ran: false, restarts: 0 } };
  try {
    for (;;) {
      run.stop = null;
      if ((await pass(run)) !== 'again') break;
      deps.log('Another run pushed first: starting over.');
    }
  } catch (err) {
    run.stop = `Publish stopped early: ${describe(err)}.`;
  }
  // after the code target, also after its stop: the site goes as far as the public head got (note 930)
  if (env.siteUrl && !env.first) {
    try {
      for (;;) {
        run.site.stop = null;
        if ((await sitePass(run)) !== 'again') break;
        deps.log('Another run pushed to the site first: starting it over.');
      }
    } catch (err) {
      run.site.ran = true;
      run.site.stop = `The site stopped early: ${describe(err)}.`;
    }
  }
  let result = { lines: [], failed: false };
  if (run.head) {
    try {
      result = await releases({ git: deps.git, env, privateApi: deps.privateApi, publicApi: deps.publicApi,
        publicHead: run.head });
    } catch (err) {
      result = { lines: [`Tags and releases stopped early: ${describe(err)}.`], failed: true };
    }
  }
  deps.log(`Published ${run.items.length}; ${run.stop ? 'stopped' : 'no stop'}.`);
  deps.summary(summaryOf(run, result.lines));
  const stopped = run.stop && !(run.emptyNote && !env.byHand);
  return { exitCode: stopped || result.failed || run.site.stop ? 1 : 0 };
}

/** The workflow's step: runs it, appends the summary to the run's, sets the exit code. */
async function main() {
  const e = process.env;
  const env = envFrom(e);
  const apiUrl = e.GITHUB_API_URL;
  const summary = (markdown) => {
    if (e.GITHUB_STEP_SUMMARY) fs.appendFileSync(e.GITHUB_STEP_SUMMARY, `${markdown}\n`);
  };
  const result = await runPublish(env, {
    git: makeGit(process.cwd()),
    privateApi: makeApi({ token: env.privateToken, repo: e.GITHUB_REPOSITORY, apiUrl }),
    publicApi: makeApi({ token: env.publicToken, repo: e.PUBLIC_REPO, apiUrl }),
    releases: copyTagsAndReleases, log: (line) => console.log(line), summary,
  });
  process.exitCode = result.exitCode;
}

module.exports = { runPublish, envFrom, parseAllow, whyRefused, main };

if (require.main === module) {
  main().catch(() => {
    console.log('Publish stopped early.');
    process.exit(1);
  });
}
