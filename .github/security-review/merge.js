'use strict';

// The Merge job: waits for the secret scan's TruffleHog check on the reviewed commit, then merges the PR with that
// commit pinned, so a newer push can't be merged unreviewed, and only into the branch its run was for. When it doesn't
// merge for a reason the author can act on, it leaves a short note in the review's comment. Its log holds fixed words
// and a GitHub status, never PR text.

const { MARKER, withMergeNote } = require('./report');
const { makeGitHub } = require('./github');

const CHECK = 'TruffleHog';
const MERGE_ERROR = "::error::Couldn't merge the PR; re-run this job, or merge it by hand.";

const statusOf = (err) => (err && err.name === 'GitHubError' && Number.isInteger(err.status) ? err.status : 'none');
const nameOf = (err) => (err && typeof err.name === 'string' && /^\w{1,40}$/.test(err.name) ? err.name : 'an error');

/** @returns {Promise<{ exitCode: 0 | 1 }>} */
async function runMerge(env, deps) {
  const { github, sleep, now, log, waitMs = 16 * 60 * 1000, pollMs = 20000, tries = 3, retryMs = 20000 } = deps;
  if (!env.base) { log('Missing settings: GITHUB_BASE_REF.'); return { exitCode: 1 }; }
  const short = env.sha.slice(0, 7);

  // best effort: a note that can't be posted changes nothing about the outcome
  async function note(text) {
    try {
      const comment = await github.getComment(env.pr);
      await github.upsertComment(env.pr, withMergeNote(comment ? comment.body : MARKER, text));
    } catch (err) {
      log(`Couldn't post the merge note (status ${statusOf(err)}).`);
    }
  }

  const began = now();
  let check = null;
  let answered = false; // a poll got an answer
  let seen = false; // a poll found a check run
  for (;;) {
    try {
      check = await github.latestCheckRun(env.sha, CHECK);
      answered = true;
      seen ||= Boolean(check);
    } catch (err) {
      check = null;
      log(`Couldn't read the ${CHECK} check (status ${statusOf(err)}).`);
    }
    if (check && check.status === 'completed') break;
    if (now() - began >= waitMs) {
      const minutes = Math.round(waitMs / 60000);
      if (answered && !seen) { // as for a PR retargeted to main, which doesn't start secret-scan.yml
        log(`${CHECK} never started.`);
        await note(`Not merged by itself: ${CHECK} never started on \`${short}\`. Push a commit, or close and reopen `
          + 'the PR, to start it.');
      } else {
        log(`${CHECK} had not finished after ${minutes} minutes.`);
        await note(`Not merged by itself: ${CHECK} hadn't finished on \`${short}\` after ${minutes} minutes. `
          + 'Re-run the Merge job, or merge by hand.');
      }
      return { exitCode: 1 };
    }
    await sleep(pollMs);
  }
  if (check.conclusion !== 'success') {
    log(`${CHECK} did not pass; nothing merged.`);
    await note(`Not merged by itself: ${CHECK} didn't pass on \`${short}\`; its check says why.`);
    return { exitCode: 0 };
  }

  for (let i = 0; i < tries; i++) {
    try {
      const pull = await github.getPull(env.pr);
      if (pull.merged) { log('The PR is already merged.'); return { exitCode: 0 }; }
      if (pull.state !== 'open') { log('The PR is closed; nothing merged.'); return { exitCode: 0 }; }
      if (pull.draft) { log('The PR is a draft; nothing merged.'); return { exitCode: 0 }; }
      if (pull.baseRef !== env.base) {
        log('The PR now targets another branch; nothing merged.');
        await note('Not merged by itself: the PR now targets another branch.');
        return { exitCode: 0 };
      }
      if (pull.headSha !== env.sha) { log('The PR has a newer commit; nothing merged.'); return { exitCode: 0 }; }
      const res = await github.merge(env.pr, env.sha);
      if (res.ok) { log('Merged.'); return { exitCode: 0 }; }
      log(`The merge was refused (status ${res.status}).`);
    } catch (err) {
      log(`The merge try failed (status ${statusOf(err)}).`);
    }
    if (i < tries - 1) await sleep(retryMs);
  }
  await note('Not merged by itself: the merge failed. Re-run the Merge job, or merge by hand.');
  log(MERGE_ERROR);
  return { exitCode: 1 };
}

/**
 * runMerge's env, and the token, from the workflow step's environment `e`, which it only reads. `base` is the branch
 * the PR targeted when the run started, GITHUB_BASE_REF, which GitHub sets for a pull_request_target run.
 */
function envFrom(e) {
  return { repo: e.GITHUB_REPOSITORY, pr: Number(e.PR), sha: e.HEAD_SHA, token: e.GITHUB_TOKEN,
    base: e.GITHUB_BASE_REF };
}

/** The workflow's step: reads its environment, runs the job, ends the process. */
async function main() {
  let result;
  try {
    const env = envFrom(process.env);
    const fetch = globalThis.fetch;
    result = await runMerge(env, {
      github: makeGitHub({ token: env.token, repo: env.repo, fetch }),
      sleep: (ms) => new Promise((resolve) => setTimeout(resolve, ms)), now: Date.now,
      log: (line) => console.log(line),
    });
  } catch (err) {
    result = { exitCode: 1 };
    const status = nameOf(err) === 'GitHubError' ? ` (status ${statusOf(err)})` : '';
    console.log(`The merge job stopped early on ${nameOf(err)}${status}.`);
  }
  process.exitCode = result.exitCode;
  process.exit();
}

module.exports = { runMerge, envFrom, main };

if (require.main === module) {
  main().catch((err) => {
    console.log(`The merge job stopped early on ${nameOf(err)}.`);
    process.exit(1);
  });
}
