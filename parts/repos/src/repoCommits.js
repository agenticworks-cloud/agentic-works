'use strict';
// A branch's commits for the repo tab (note 109, call 20), read by the Repos part itself with the tab's account, so it
// works with the PRs part off.
const { wordsOf } = require('./github.js');

const COMMITS_SHOWN = 30;
const FILES_SHOWN = 50;

/** A commit's hash: 7 to 40 characters of 0-9a-f. */
const isSha = (s) => typeof s === 'string' && /^[0-9a-f]{7,40}$/.test(s);

/**
 * The branch's newest commits, with whether GitHub gave all COMMITS_SHOWN (so that there may be more). The branch is
 * checked alongside: a branch GitHub says it no longer has answers { ok: false, missing: true } over a failed list,
 * but only while the repo itself can be read (an unreadable repo answers 404 to everything, and that is the words of
 * a repo, not of a branch), and never for an empty repo, whose list is wordsOf's 'empty' (note 109, call 39). Any
 * other failure is { ok: false, error } in wordsOf's words.
 */
async function readCommits({ client, repo, account, branch }) {
  const [owner, name] = repo.split('/');
  const [list, has, info] = await Promise.allSettled([
    client.listCommits(owner, name, branch, { perPage: COMMITS_SHOWN }),
    client.hasBranch(owner, name, branch),
    client.getRepo(owner, name),
  ]);
  if (list.status === 'fulfilled') {
    const commits = list.value.slice(0, COMMITS_SHOWN);
    return { ok: true, commits, full: commits.length >= COMMITS_SHOWN };
  }
  // an empty repo answers its list 409 and every branch 404: it has no commits yet, and no branch of it is missing
  if (list.reason && list.reason.kind === 'empty') return { ok: false, error: wordsOf(list.reason, { repo, account }) };
  if (has.status === 'fulfilled' && has.value === false && info.status === 'fulfilled') return { ok: false, missing: true };
  return { ok: false, error: wordsOf(list.reason, { repo, account }) };
}

/**
 * One commit for its page (note 109, call 21): its files cut to FILES_SHOWN with `filesTotal` the number GitHub listed,
 * and `pr`, the PR it came in by: the merged one into `branch`, else the first merged, else null (also when that
 * cannot be read). A failure is { ok: false, error } in wordsOf's words.
 */
async function readCommit({ client, repo, account, branch, sha }) {
  const [owner, name] = repo.split('/');
  const [got, pulls] = await Promise.allSettled([client.getCommit(owner, name, sha), client.commitPulls(owner, name, sha)]);
  if (got.status !== 'fulfilled') return { ok: false, error: wordsOf(got.reason, { repo, account }) };
  const merged = pulls.status === 'fulfilled' && Array.isArray(pulls.value) ? pulls.value.filter((p) => p && p.merged) : [];
  const into = merged.find((p) => p.base === branch) || merged[0];
  const commit = { ...got.value, files: got.value.files.slice(0, FILES_SHOWN), filesTotal: got.value.files.length };
  return { ok: true, commit, pr: into ? { number: into.number } : null };
}

module.exports = { COMMITS_SHOWN, FILES_SHOWN, isSha, readCommits, readCommit };
