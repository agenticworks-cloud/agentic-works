'use strict';
// Publish: copies each merge of the private main whose review passed to the public repo's main as one commit under the
// PR's title, pushed with the GitHub App's token. A run reads the private main's first-parent line after the commit
// whose files the public head holds, stops at the first merge that may not go out, and pushes each commit alone, never
// forced. A token reaches git only in one call's environment (authEnv). The log holds counts and short ids; the
// summary, which Sean reads, holds PR numbers, short ids and fixed words, never a title, a file's content or a key.
// Why: docs/notes/119-going-public.md, "Publishing" and "Decided for the build".
const fs = require('fs');
const { makeGit, authEnv, GitError } = require('./git');
const { treeOf, firstParents, findPlace, titleOf } = require('./history');
const { CHECK_CONTEXT, gateOf, readsEveryFile } = require('./gate');
const { makeApi } = require('./github');
const { GitHubError } = require('../security-review/github');
const { copyTagsAndReleases } = require('./releases');

const RECENT = 50;
const PRIVATE_MAIN = 'refs/remotes/private/main';
const PUBLIC_MAIN = 'refs/remotes/public/main';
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

const ONE_STOP = {
  workflows: 'the App lacks the Workflows permission.',
  rules: "the public repo's rules refused it: is the App on both rulesets' bypass lists?",
  token: "the App's token was refused: check its key, and that it is installed on the public repo.",
};

/** The words for a refused push: `refusal` is whyRefused's answer, `code` git's exit code. */
function refusalText({ kind, places }, code) {
  if (kind === 'secret') {
    const at = places.length ? ` at ${places.map((p) => `\`${p}\``).join(', ')}` : '';
    return `push protection found what looks like a key${at}. If it is a key, change it; then remove it through a PR, `
      + 'and run Publish by hand with as-one-commit.';
  }
  return ONE_STOP[kind] || `the push was refused (git exit ${code}).`;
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
    return publish(run, [{ label, stopLabel: 'the update', message: 'Update', tree: last.tree, time: last.time }]);
  }
  return publish(run, plan.map((p) => ({ label: `#${p.pr}`, stopLabel: `#${p.pr} (\`${p.short}\`)`,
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
  return publish(run, [{ label: 'First public version', stopLabel: 'the first public version',
    message: 'First public version', tree: head.tree, time: head.time }]);
}

/** Makes and pushes each commit alone, in order, on the public head; a refusal stops the run (or starts it over). */
async function publish(run, commits) {
  const { env, deps } = run;
  const { git, log } = deps;
  if (commits.length === 0) return null;
  const bot = await deps.publicApi.botUser(env.appSlug);
  for (const c of commits) {
    const sha = git(['commit-tree', c.tree, ...(run.head ? ['-p', run.head] : [])], {
      input: `${c.message}\n`,
      env: { GIT_AUTHOR_NAME: bot.name, GIT_AUTHOR_EMAIL: bot.email, GIT_COMMITTER_NAME: bot.name,
        GIT_COMMITTER_EMAIL: bot.email, GIT_AUTHOR_DATE: `@${c.time} +0000` },
    }).trim();
    try {
      git(['push', env.publicUrl, `${sha}:refs/heads/main`], { env: authEnv(env.publicToken) });
    } catch (err) {
      if (!(err instanceof GitError)) throw err;
      const why = whyRefused(err.stderr);
      log(`The push of ${sha.slice(0, 7)} was refused (${why.kind}).`);
      if (why.kind === 'behind') {
        if (run.restarts++ === 0) return 'again';
        run.stop = 'Another run pushed at the same time, twice: run Publish again.';
      } else {
        run.stop = `Stopped at ${c.stopLabel}: ${refusalText(why, err.code)}`;
      }
      return null;
    }
    run.head = sha;
    run.items.push(`- ${c.label} → \`${sha.slice(0, 7)}\``);
    log(`Pushed ${sha.slice(0, 7)}.`);
  }
  return null;
}

/** The summary's markdown: the published commits (or none), the stop's paragraph, and what the releases said. */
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
  return blocks.join('\n\n');
}

/**
 * Runs Publish. `deps.releases({ git, env, privateApi, publicApi, publicHead })` is called after the commits, also
 * after a stop; it answers { lines, failed }.
 * @returns {Promise<{ exitCode: 0 | 1 }>}
 */
async function runPublish(env, deps) {
  const releases = deps.releases || NO_RELEASES;
  const run = { env, deps, items: [], stop: null, head: null, emptyNote: null, restarts: 0 };
  try {
    for (;;) {
      run.stop = null;
      if ((await pass(run)) !== 'again') break;
      deps.log('Another run pushed first: starting over.');
    }
  } catch (err) {
    run.stop = `Publish stopped early: ${describe(err)}.`;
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
  return { exitCode: stopped || result.failed ? 1 : 0 };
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
