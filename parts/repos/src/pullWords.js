'use strict';
// What the ↓ on a copy says (note 510, "The arrow that pulls"): how far behind GitHub it is; and why a pull did not go
// through, for the box under the ↓ that was clicked: one line, then the commits or files in the way, or git's own words,
// with how many more there are, then what to do about them.
const { gitError } = require('./branches.js');

const COMMITS = 3, FILES = 5;   // the box names at most this many
const LONGEST = 4095;           // git cuts an error off at this many bytes, and the files it lists with it
const SAME = 'Nothing here was changed.';
// the lines of a failed merge that don't say why: git's hints and its progress, and each file that Git LFS gets
const NO_REASON = /^(hint:|Updating files: |Filtering content: |Downloading )/;
// a merge takes this lock before it writes a file: without it, it has written none, and what changed here meanwhile is the
// work of the git that has it
const NO_LOCK = /^(?:error|fatal): Unable to create '.*index\.lock': (.*)$/m;

/** How far `branch` is behind `of`, the branch on GitHub it goes with, named when it is another one; `count` null when
 *  GitHub can't say how many commits. */
function behindText({ branch, of }, count) {
  return count === null ? 'GitHub has newer commits' : `${count} ${count === 1 ? 'commit' : 'commits'} behind${of === branch ? '' : ` ${of}`}`;
}

/** `newest`, the branch's own commits as `hash subject`, the last made first: the first COMMITS of `own`. */
function ownCommits(branch, own, newest) {
  return {
    text: `Not pulled: ${branch} has ${own} ${own === 1 ? 'commit' : 'commits'} of its own, so it can't just move forward.`,
    items: newest, more: Math.max(0, own - newest.length), last: `${SAME} Merge or rebase it in a terminal.`,
  };
}

/** What was to come from GitHub did not, and `what` says so: `error`, mostly git's words. */
const failed = (what) => (error) => ({ text: `Not pulled: ${what}.`, items: error.split('\n'), more: 0, last: SAME });
const fetchFailed = failed('the fetch failed'), filesFailed = failed('the new files could not be made ready');   // pullFiles.js

/**
 * The files git says are in the way, those changed and those it doesn't track (an ignored one is one of these), each
 * once. It lists them indented under a line that says which, and may do so twice: staged changes, then the others.
 */
function inTheWay(stderr) {
  const changed = new Set(), untracked = new Set();
  let list = null;
  for (const line of stderr.split(/\r?\n/)) {
    if (/local changes to the following files would be overwritten/.test(line)) list = changed;
    else if (/untracked working tree files would be/.test(line)) list = untracked;
    else if (list && line.startsWith('\t')) list.add(line.slice(1));
    else list = null;
  }
  return { changed: [...changed], untracked: [...untracked] };
}

/** git would not move the branch forward: the files in the way; else its own words, without those that don't say why, and
 *  the copy's files it had `written` by then, null when that can't be said. */
function mergeRefused(res, written) {
  const { changed, untracked } = inTheWay(res.stderr);
  const c = changed.length, u = untracked.length;
  const files = (n) => `${n} ${n === 1 ? 'file' : 'files'}`, them = (n) => (n === 1 ? 'it' : 'them');
  if (!c && !u) {
    const says = (items, last) => ({ text: 'Not pulled. Git says:', items, more: 0, last });
    const [line, reason] = NO_LOCK.exec(res.stderr) || [];
    if (line) return says([line], /^File exists/.test(reason) ? `${SAME} Another git is at work here: pull again once it is done. If none is, delete that file first.` : SAME);
    const names = written && written.slice(0, FILES).join(', ') + (written.length > FILES ? ` and ${written.length - FILES} more` : '');
    return says(gitError(res, 'git merge failed', NO_REASON).split('\n'), !written ? '' : !names ? SAME
      : `It stopped halfway, with ${files(written.length)} here changed already: ${names}. Undo that in a terminal, then pull again.`);
  }
  const least = res.stderr.split(/^(?=error: )/m).some((e) => Buffer.byteLength(e) >= LONGEST) ? 'at least ' : '';
  const which = least + (c && u ? `${files(c)} you changed and ${u} git doesn't track` : c ? `${files(c)} you changed` : `${files(u)} git doesn't track`);
  const what = c && u ? `Stash or undo your changes, move or delete the ${u === 1 ? 'other' : 'others'}` : c ? `Stash or undo your changes to ${them(c)}` : `Move or delete ${them(u)}`;
  const all = [...changed, ...untracked];
  return { text: `Not pulled: ${which} would be overwritten.`, items: all.slice(0, FILES), more: Math.max(0, all.length - FILES), last: `${SAME} ${what}, then pull again.` };
}

module.exports = { behindText, ownCommits, fetchFailed, filesFailed, mergeRefused, COMMITS };
