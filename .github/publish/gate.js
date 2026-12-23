'use strict';
// The gate a merge of the private main passes to go public: the review passed on the PR's own head, or Check main
// passed on the merge, or the PR is on the allow list. Also the words of Check main's status, which Publish reads to
// know a check covered every file. Why: docs/notes/910-repo.going-public.md.

const REVIEW_CONTEXT = 'Security review';
const CHECK_CONTEXT = 'Main check';

/** Check main's status description: its scope, then what it found and could not read. */
function checkDescription(scope, { findings, notRead }) {
  const parts = [];
  if (findings > 0) parts.push(`${findings} ${findings === 1 ? 'finding' : 'findings'}`);
  if (notRead > 0) parts.push(`${notRead} not read`);
  return `${scope === 'tree' ? 'Every file:' : 'This merge:'} ${parts.length ? parts.join(', ') : 'nothing found'}`;
}

/** Whether a Main check description says every file was read. */
const readsEveryFile = (description) => String(description || '').startsWith('Every file:');

/**
 * Which gate lets `merge` out: 'review' (Security review succeeded on the merged PR head, parents[1]), 'check' (Main
 * check succeeded on the merge), 'allow' (the PR is on the allow list), or null.
 */
async function gateOf(merge, { pr, allow, statusOf }) {
  const succeeded = async (sha, context) => {
    const status = sha ? await statusOf(sha, context) : null;
    return Boolean(status) && status.state === 'success';
  };
  if (await succeeded(merge.parents[1], REVIEW_CONTEXT)) return 'review';
  if (await succeeded(merge.sha, CHECK_CONTEXT)) return 'check';
  return allow.includes(pr) ? 'allow' : null;
}

module.exports = { REVIEW_CONTEXT, CHECK_CONTEXT, checkDescription, readsEveryFile, gateOf };
