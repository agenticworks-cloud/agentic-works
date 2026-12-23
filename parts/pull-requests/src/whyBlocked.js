'use strict';
// Why GitHub blocks a PR that is approved with its checks passed (design 101, "Why a PR is blocked"). A rule on commit
// messages counts every commit of the branch, the "Merge branch …" ones an update adds included, but a squash merge makes
// one commit: when that one's message meets the rule, the PR can merge that way, though GitHub still says BLOCKED.
//
// An admin's merge can go past a branch's protection, so `squash` is true only when the message rule is all that is in
// the way: each other thing the branch asks for is known to be met, and anything not known here keeps the PR blocked.
const vm = require('node:vm');

const MATCH_MS = 100;   // for one rule's pattern over all the messages; the pattern is the repo's, and could run forever

// For the PRs that would say "blocked", by id. The aliases keep clear of the detail query's fields.
const WHY_FIELDS = `
  id isMergeQueueEnabled viewerMergeHeadlineText(mergeType: SQUASH) viewerMergeBodyText(mergeType: SQUASH)
  allCommits: commits(first: 100) { totalCount nodes { commit { message } } }
  baseRef {
    branchProtectionRule { requiresStatusChecks requiredStatusCheckContexts requiresApprovingReviews requiresConversationResolution
      requiresCommitSignatures requiresDeployments requireLastPushApproval restrictsPushes lockBranch }
    refUpdateRule { requiredApprovingReviewCount requiredStatusCheckContexts requiresConversationResolution requiresSignatures }
    rules(first: 100) { pageInfo { hasNextPage } nodes { type repositoryRuleset { name enforcement } parameters {
      ... on CommitMessagePatternParameters { name negate operator pattern }
      ... on RequiredStatusChecksParameters { requiredStatusChecks { context } }
      ... on PullRequestParameters { requiredApprovingReviewCount requiredReviewThreadResolution requireLastPushApproval allowedMergeMethods }
    } } }
  }`;

// Rules that a squash merge of a PR never breaks.
const HARMLESS = new Set(['CREATION', 'DELETION', 'NON_FAST_FORWARD', 'REQUIRED_LINEAR_HISTORY', 'COPILOT_CODE_REVIEW']);

/** For each message, whether it meets a commit message rule; null when the rule can't be run here. */
function meets({ operator, pattern, negate }, messages) {
  if (typeof pattern !== 'string') return null;
  const op = String(operator).toUpperCase();
  let hits;
  if (op === 'STARTS_WITH') hits = messages.map((m) => m.startsWith(pattern));
  else if (op === 'ENDS_WITH') hits = messages.map((m) => m.endsWith(pattern));
  else if (op === 'CONTAINS') hits = messages.map((m) => m.includes(pattern));
  else if (op === 'REGEX') {
    // GitHub's patterns are RE2: with `u`, one JavaScript would read differently (\A, \z) is an error, not a wrong answer
    try {
      hits = Array.from(vm.runInNewContext('const r = new RegExp(p, "u"); messages.map((m) => r.test(m))', { p: pattern, messages }, { timeout: MATCH_MS }));
    } catch (_) { return null; }
  } else return null;
  return hits.map((hit) => hit !== (negate === true));
}

/**
 * { squash, reasons } for a PR GitHub says is BLOCKED, from what WHY_FIELDS read for it: `squash` when a squash merge
 * meets everything the branch asks for, `reasons` for the row's tooltip. Null when it wasn't read.
 */
function whyBlocked(pr, node) {
  const base = node && node.baseRef;
  const commits = node && node.allCommits && node.allCommits.nodes;
  if (!base || !base.rules || !Array.isArray(base.rules.nodes) || !Array.isArray(commits)) return null;
  const reasons = [];
  let explained = false;   // a message rule that the commits break and a squash meets
  let other = false;       // something else in the way, or that may be
  const stop = (why) => { other = true; if (why && !reasons.includes(why)) reasons.push(why); };
  const unknown = (what) => stop(`${what} can't be checked here.`);

  const messages = commits.map((c) => String((c && c.commit && c.commit.message) || ''));
  const headline = node.viewerMergeHeadlineText;
  const squashed = [headline, node.viewerMergeBodyText].filter(Boolean).join('\n\n');
  if (!headline) unknown('A squash merge\'s message');

  const required = new Set();
  let approval = false, resolved = false, squashAllowed = !!(pr.mergeMethods && pr.mergeMethods.squash);

  // The branch's protection: whole for an admin, null for others, who are told what binds them in refUpdateRule.
  const guard = base.branchProtectionRule || {}, update = base.refUpdateRule || {};
  if (guard.requiresStatusChecks) for (const c of guard.requiredStatusCheckContexts || []) required.add(c);
  for (const c of update.requiredStatusCheckContexts || []) required.add(c);
  if (guard.requiresApprovingReviews || update.requiredApprovingReviewCount > 0) approval = true;
  if (guard.requiresConversationResolution || update.requiresConversationResolution) resolved = true;
  if (guard.requiresCommitSignatures || update.requiresSignatures) unknown('Signed commits, which the branch requires,');
  if (guard.requiresDeployments) unknown('The deployments the branch requires');
  if (guard.requireLastPushApproval) unknown('The approval of the last push, which the branch requires,');
  if (guard.restrictsPushes) unknown('Who may push to the branch');
  if (guard.lockBranch) stop('The branch is locked.');
  if (node.isMergeQueueEnabled) unknown('The branch\'s merge queue');

  if (!base.rules.pageInfo || base.rules.pageInfo.hasNextPage) unknown('The branch\'s other rules');
  for (const r of base.rules.nodes) {
    const set = (r && r.repositoryRuleset) || {}, p = (r && r.parameters) || {};
    if (set.enforcement === 'EVALUATE' || set.enforcement === 'DISABLED') continue;
    const type = String(r && r.type);
    if (HARMLESS.has(type)) continue;
    if (type === 'COMMIT_MESSAGE_PATTERN') {
      const name = `rule "${set.name || 'commit messages'}"${p.name ? ` (${p.name})` : ''}`;
      const met = meets(p, [...messages, squashed]);
      if (!met) { unknown(`The ${name}`); continue; }
      const squashMeets = met.pop();
      const broken = met.filter((m) => !m).length;
      if (broken && squashMeets) explained = true;
      if (broken) {
        reasons.push(`GitHub blocks it: ${broken} of ${messages.length} commits ${broken === 1 ? 'doesn\'t' : 'don\'t'} meet the ${name}`
          + `${squashMeets ? '.' : ', nor does a squash merge\'s message.'}`);
      }
      if (!squashMeets) stop(broken ? null : `A squash merge's message doesn't meet the ${name}.`);
    } else if (type === 'REQUIRED_STATUS_CHECKS') {
      if (!Array.isArray(p.requiredStatusChecks)) unknown('The checks the branch requires');
      else for (const c of p.requiredStatusChecks) required.add(c && c.context);
    } else if (type === 'PULL_REQUEST') {
      if (p.requiredApprovingReviewCount > 0) approval = true;
      if (p.requiredReviewThreadResolution) resolved = true;
      if (p.requireLastPushApproval) unknown('The approval of the last push, which the branch requires,');
      if (Array.isArray(p.allowedMergeMethods) && !p.allowedMergeMethods.includes('SQUASH')) squashAllowed = false;
    } else unknown(`The branch's rule on ${type.toLowerCase().replace(/_/g, ' ')}`);
  }

  for (const name of required) {
    const runs = (pr.checks || []).filter((c) => c.name === name);
    if (!runs.length || runs.some((c) => c.state !== 'success')) stop(`The required check "${name}" hasn't passed.`);
  }
  if (approval && pr.reviewDecision !== 'APPROVED') stop('It needs an approval.');
  if (resolved && pr.unresolvedThreads > 0) stop(`${pr.unresolvedThreads} review comment${pr.unresolvedThreads === 1 ? '' : 's'} must be resolved.`);

  const squash = explained && !other && squashAllowed;
  if (squash) reasons.push('A squash merge\'s message meets it, so it can merge that way.');
  else if (explained && !squashAllowed) reasons.push('A squash merge would meet it, but the repo doesn\'t allow squash merges into this branch.');
  if (!reasons.length) reasons.push('GitHub doesn\'t say what blocks it.');
  return { squash, reasons };
}

module.exports = { whyBlocked, WHY_FIELDS };
