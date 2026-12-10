'use strict';
// Reads the private main's first-parent history for Publish and Check main: each merge as one commit, the tree a commit
// holds, where a tree last stood, and the PR number and title a merge recorded. Each function takes `git`, a runner
// called as git(args) or git(args, { buffer }): Publish's own or the review's. Why: docs/notes/119-going-public.md.

/**
 * @typedef {object} Commit
 * @property {string} sha
 * @property {string} short   its first 7 characters
 * @property {string[]} parents
 * @property {string} tree
 * @property {string} message
 * @property {number} time    the committer's, Unix seconds
 */

/** The tree SHA of `rev`. */
const treeOf = (git, rev) => git(['rev-parse', `${rev}^{tree}`]).trim();

/** @returns {Commit[]} head's first-parent line after `after` (all of it when null), oldest first. */
function firstParents(git, head, after = null) {
  const out = git(['log', '--first-parent', '--reverse', '-z', '--format=%H%x1f%P%x1f%T%x1f%ct%x1f%B',
    after ? `${after}..${head}` : head]);
  return out.split('\0').filter((record) => record !== '').map((record) => {
    const [sha, parents, tree, time, ...message] = record.split('\x1f');
    return { sha, short: sha.slice(0, 7), parents: parents ? parents.split(' ') : [], tree,
      message: message.join('\x1f').trim(), time: Number(time) };
  });
}

/** The newest commit on head's first-parent line whose tree is `tree`, or null. */
function findPlace(git, head, tree) {
  const out = git(['log', '--first-parent', '--format=%H %T', head]);
  for (const line of out.split('\n')) {
    const [sha, t] = line.split(' ');
    if (t === tree) return sha;
  }
  return null;
}

/**
 * The PR a merge's message names and its title: "<title> (#<n>)" gives the title less that number; "Merge pull request
 * #<n> from <branch>" gives the third line. Anything else, or an empty title, is null.
 */
function titleOf(message) {
  const lines = message.split('\n');
  const squash = /^(.*) \(#(\d+)\)$/.exec(lines[0]);
  if (squash && squash[1].trim() !== '') return { pr: Number(squash[2]), title: squash[1] };
  const merge = /^Merge pull request #(\d+) from .+/.exec(lines[0]);
  if (merge) {
    const title = (lines[2] || '').trim();
    return title ? { pr: Number(merge[1]), title } : null;
  }
  return null;
}

module.exports = { treeOf, firstParents, findPlace, titleOf };
