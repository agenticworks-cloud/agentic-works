'use strict';
// A branch's commits for the repo tab (note 109, call 20), read by the Repos part itself with the tab's account, so it
// works with the PRs part off.
const { wordsOf } = require('./github.js');

const COMMITS_SHOWN = 30;

/** A commit's hash: 7 to 40 characters of 0-9a-f. */
const isSha = (s) => typeof s === 'string' && /^[0-9a-f]{7,40}$/.test(s);

/**
 * The branch's newest commits, with whether GitHub gave all COMMITS_SHOWN (so that there may be more). The branch is
 * checked alongside: a branch GitHub says it no longer has answers { ok: false, missing: true } over any failed list,
 * but only while the repo itself can be read (an unreadable repo answers 404 to everything, and that is the words of
 * a repo, not of a branch). Any other failure is { ok: false, error } in wordsOf's words.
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
  if (has.status === 'fulfilled' && has.value === false && info.status === 'fulfilled') return { ok: false, missing: true };
  return { ok: false, error: wordsOf(list.reason, { repo, account }) };
}

module.exports = { COMMITS_SHOWN, isSha, readCommits };
