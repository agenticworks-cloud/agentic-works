'use strict';
// GitHub client, GraphQL but for two calls (design 530, "The query" and "Polling"): the list query, the detail query, merge,
// branch update, and error mapping (a primary rate limit is kind 'rate', which the poller waits out). Also the two readings
// of a repo's tab (note 520), its open PRs and one PR's page, and asking for a review (design 530, "Asking for a review"):
// whom he asked before, the search, and by the REST API the ask and taking it back. Every HTTP call goes through one
// injectable request(token, body, at), where `at` is the REST call's method and path.
const https = require('node:https');
const { parseOrigin } = require('./origin');
const { rowState } = require('./model');
const { whyBlocked, WHY_FIELDS } = require('./whyBlocked');

const API = 'https://api.github.com';
const ENDPOINT = `${API}/graphql`;
const REST_HEADERS = { Accept: 'application/vnd.github+json', 'X-GitHub-Api-Version': '2022-11-28' };
const SEARCH = 'is:pr is:open author:@me archived:false';
const PAGE = 50;
const MAX_PAGES = 4;
const BATCH = 6;   // PRs to a request (design 530, "Six PRs to a request, five requests at once"),
const SIDE = 5;    // and requests under way at once
const TIMEOUT_MS = 20000;
const RATE = 'rateLimit { remaining resetAt cost }';
const MIN_RATE_WAIT_MS = 5000;
const UNKNOWN_RATE_WAIT_MS = 60000;
const CHECK_PAGES = 10;   // of a PR's checks, 100 to a page; the first comes with the PR
// Stands in for checks that weren't read, so that the PR counts as still running. It is marked `tooMany` where a PR has more
// than are ever read: reading it again finds no more.
const MORE_CHECKS = { name: 'more checks', state: 'pending' };

const LIST_QUERY = `query($q: String!, $after: String) {
  search(query: $q, type: ISSUE, first: ${PAGE}, after: $after) {
    pageInfo { hasNextPage endCursor }
    nodes { ... on PullRequest {
      id url updatedAt headRefOid mergeable mergeStateStatus isDraft reviewDecision viewerCanUpdateBranch
      commits(last: 1) { nodes { commit { statusCheckRollup { state } } } }
    } }
  }
  ${RATE}
}`;

// The PRs that ask for a review of his (design 530, "Review requests"), the one updated last first: by name (a request
// to him alone), and every one, his teams' too. Both leave out those he has reviewed: GitHub ends a request at a review.
const REQUESTED_BY_NAME = 'is:pr is:open archived:false user-review-requested:@me sort:updated-desc';
const REQUESTED = 'is:pr is:open archived:false review-requested:@me sort:updated-desc';
const REQUESTS_QUERY = `query($q: String!, $after: String) {
  search(query: $q, type: ISSUE, first: ${PAGE}, after: $after) {
    issueCount
    pageInfo { hasNextPage endCursor }
    nodes { ... on PullRequest {
      url number title isDraft createdAt updatedAt author { login __typename ... on User { name } } repository { nameWithOwner }
    } }
  }
  ${RATE}
}`;

// A person or a team asked for a review. A team's name goes by another name here: a person may have none, a team always
// has one, and one name can't be both in a query.
const TEAM = ' ... on Team { slug teamName: name }';
const REVIEWER = `__typename ... on User { login name }${TEAM}`;

// Some of a commit's checks, and the place where the next ones start.
const CHECKS = `{ pageInfo { hasNextPage endCursor } nodes {
    __typename
    ... on CheckRun { name status conclusion databaseId checkSuite { workflowRun { runNumber event workflow { id } } } }
    ... on StatusContext { context state }
  } }`;

const DETAIL_FIELDS = `
  id number title body url isDraft createdAt updatedAt state author { login } viewerCanUpdateBranch
  repository { nameWithOwner viewerPermission squashMergeAllowed mergeCommitAllowed rebaseMergeAllowed }
  mergeable mergeStateStatus reviewDecision headRefOid
  reviewRequests(first: 20) { nodes { requestedReviewer { ${REVIEWER} } } }
  commits(last: 1) { nodes { commit { statusCheckRollup { id contexts(first: 100) ${CHECKS} } } } }
  reviews(last: 20) { nodes { author { login } body state commit { oid } submittedAt } }
  reviewThreads(first: 50) { nodes { isResolved } }`;

const DETAIL_QUERY = `query($ids: [ID!]!) {
  nodes(ids: $ids) { ... on PullRequest {${DETAIL_FIELDS} } }
  ${RATE}
}`;

// The next checks of several commits, each list read on from the same place (design 530, "All of a PR's checks").
const CHECKS_QUERY = `query($ids: [ID!]!, $after: String!) {
  nodes(ids: $ids) { ... on StatusCheckRollup { id contexts(first: 100, after: $after) ${CHECKS} } }
  ${RATE}
}`;

// Why GitHub blocks a PR (design 530, "Why a PR is blocked"), asked only for those whose row would say "blocked".
const WHY_QUERY = `query($ids: [ID!]!) {
  nodes(ids: $ids) { ... on PullRequest {${WHY_FIELDS} } }
  ${RATE}
}`;

const URL_QUERY = `query($url: URI!) {
  resource(url: $url) { ... on PullRequest {${DETAIL_FIELDS} } }
  ${RATE}
}`;

// A repo's tab (note 520): which its open PRs are, the one updated last first, and one PR's page.
const REPO_PULLS_QUERY = `query($owner: String!, $name: String!, $base: String) {
  repository(owner: $owner, name: $name) {
    pullRequests(states: OPEN, baseRefName: $base, first: 30, orderBy: { field: UPDATED_AT, direction: DESC }) {
      totalCount
      nodes { id }
    }
  }
  ${RATE}
}`;

// Where a repo's open PRs go: the base of the 100 most recently updated, and how many are open in all.
const REPO_BASES_QUERY = `query($owner: String!, $name: String!) {
  repository(owner: $owner, name: $name) {
    pullRequests(states: OPEN, first: 100, orderBy: { field: UPDATED_AT, direction: DESC }) {
      totalCount
      nodes { baseRefName }
    }
  }
  ${RATE}
}`;

const PAGE_FIELDS = `
  bodyHTML createdAt mergedBy { login } baseRefName headRefName additions deletions changedFiles
  firstCommits: commits(first: 3) { totalCount nodes { commit { messageHeadline } } }
  comments(last: 30) { totalCount nodes { author { login } createdAt bodyHTML } }
  pageReviews: reviews(last: 30) { totalCount nodes { author { login } state submittedAt bodyHTML
    comments(first: 20) { nodes { path line originalLine bodyHTML } } } }`;

const PULL_PAGE_QUERY = `query($owner: String!, $name: String!, $number: Int!) {
  repository(owner: $owner, name: $name) {
    pullRequest(number: $number) {${DETAIL_FIELDS}${PAGE_FIELDS} }
  }
  ${RATE}
}`;

const MERGE_QUERY = `mutation($input: MergePullRequestInput!) {
  mergePullRequest(input: $input) { pullRequest { id } }
}`;

const UPDATE_QUERY = `mutation($input: UpdatePullRequestBranchInput!) {
  updatePullRequestBranch(input: $input) { pullRequest { id } }
}`;

// Asking for a review (design 530, "Asking for a review"): whom he asked on his last 50 PRs in a repo, and the search.
const ASKED_BEFORE_QUERY = `query($q: String!) {
  viewer { login }
  search(query: $q, type: ISSUE, first: 50) {
    nodes { ... on PullRequest { timelineItems(last: 20, itemTypes: [REVIEW_REQUESTED_EVENT]) { nodes {
      ... on ReviewRequestedEvent { actor { login } requestedReviewer { ${REVIEWER} } }
    } } } }
  }
  ${RATE}
}`;

const PEOPLE_QUERY = `query($owner: String!, $name: String!, $text: String!) {
  repository(owner: $owner, name: $name) { assignableUsers(first: 8, query: $text) { totalCount nodes { login name } } }
  ${RATE}
}`;

// GitHub refuses a team that can't read the repo, so each one found says which repos of this name it has. Many match a short
// text and few of them can: of the first 50, a dozen; of the first 8, two or three.
const TEAMS_QUERY = `query($owner: String!, $name: String!, $text: String!) {
  repositoryOwner(login: $owner) { ... on Organization { teams(first: 50, query: $text) { nodes {
    slug name repositories(first: 100, query: $name) { nodes { nameWithOwner } }
  } } } }
  ${RATE}
}`;

class GitHubError extends Error {
  constructor(kind, message, extra) {
    super(message);
    this.name = 'GitHubError';
    this.kind = kind;
    if (extra && extra.status !== undefined) this.status = extra.status;
    if (extra && extra.retryAfterMs !== undefined) this.retryAfterMs = extra.retryAfterMs;
    if (extra && extra.ssoUrl !== undefined) this.ssoUrl = extra.ssoUrl;
  }
}

/**
 * POSTs a GraphQL body; with `at`, sends the body to that path of the REST API by its method. Rejects only on network
 * errors and timeouts; HTTP statuses resolve.
 */
function defaultRequest(token, body, at = null) {
  return new Promise((resolve, reject) => {
    const payload = JSON.stringify(body);
    const req = https.request(at ? API + at.path : ENDPOINT, {
      method: at ? at.method : 'POST',
      headers: {
        Authorization: `bearer ${token}`,
        'User-Agent': 'kestrel',
        ...(at ? REST_HEADERS : {}),
        'Content-Type': 'application/json',
        'Content-Length': Buffer.byteLength(payload),
      },
      timeout: TIMEOUT_MS,
    }, (res) => {
      const chunks = [];
      res.on('data', (c) => chunks.push(c));
      res.on('error', reject);
      res.on('end', () => {
        let json = null;
        try { json = JSON.parse(Buffer.concat(chunks).toString('utf8')); } catch (e) { json = null; }
        resolve({ status: res.statusCode, headers: res.headers, json });
      });
    });
    req.on('timeout', () => req.destroy(Object.assign(new Error('request timed out'), { code: 'ETIMEDOUT' })));
    req.on('error', reject);
    req.end(payload);
  });
}

/**
 * The checks that count (design 530, "Which run of a check counts"). A workflow can run more than once on a commit, as when
 * an edit of the PR's text starts it again, and GitHub lists the checks of every run. Of a check the newest run counts, by the
 * check's id: a run that is started again keeps its number. A cancelled one doesn't count either once a newer run of its
 * workflow does something: that one comes to the check, or finds that it needs none. A run that only skips has done nothing.
 */
function newestRuns(checks) {
  const runOf = (c) => (c.checkSuite && c.checkSuite.workflowRun) || null;
  const ranAgain = (c, d) => {   // d is of a newer run of c's workflow, for the same event
    const a = runOf(c), b = runOf(d);
    return !!a && !!b && a.workflow.id === b.workflow.id && a.event === b.event && a.runNumber !== b.runNumber && d.databaseId > c.databaseId;
  };
  return checks.filter((c) => !checks.some((d) => d.conclusion !== 'SKIPPED' && ranAgain(c, d)
    && (d.name === c.name || (c.conclusion === 'CANCELLED' && d.conclusion !== 'CANCELLED'))));
}

/** Those that count: a CheckRun node -> { name, state }; a StatusContext node -> { name, state, commitStatus: true }. */
function normalizeChecks(contexts) {
  const FAILED_RUN = ['FAILURE', 'TIMED_OUT', 'CANCELLED', 'ACTION_REQUIRED', 'STARTUP_FAILURE'];
  return newestRuns((contexts || []).filter(Boolean)).map((c) => {
    if (c.__typename === 'StatusContext' || c.context !== undefined) {
      const state = c.state === 'PENDING' || c.state === 'EXPECTED' ? 'pending'
        : c.state === 'FAILURE' || c.state === 'ERROR' ? 'failure' : 'success';
      return { name: c.context, state, commitStatus: true };
    }
    const state = c.status !== 'COMPLETED' ? 'pending' : FAILED_RUN.includes(c.conclusion) ? 'failure' : 'success';
    return { name: c.name, state };
  });
}

const nodesOf = (conn) => (conn && conn.nodes) || [];

/** What GitHub gives of the checks of a PR's head commit, or null when it has none. */
function rollupOf(n) {
  const last = nodesOf(n.commits)[0];
  return (last && last.commit && last.commit.statusCheckRollup) || null;
}
/** Whether the commit has more checks than those read. */
const hasMore = (rollup) => !!rollup && !!rollup.contexts && !!rollup.contexts.pageInfo && rollup.contexts.pageInfo.hasNextPage;

function toListItem(n) {
  const rollup = rollupOf(n);
  return {
    id: n.id, url: n.url, updatedAt: n.updatedAt, headOid: n.headRefOid, mergeable: n.mergeable, canUpdateBranch: n.viewerCanUpdateBranch === true,
    mergeState: n.mergeStateStatus, isDraft: n.isDraft, reviewDecision: n.reviewDecision || null,
    rollup: (rollup && rollup.state) || null,
  };
}

/** A PR that asks for his review: who opened it by name, else by login; `bot`, whether an app did. */
function toRequest(n) {
  const a = n.author;
  return {
    url: n.url, repo: (n.repository && n.repository.nameWithOwner) || '', number: n.number, title: n.title || '',
    author: (a && (a.name || a.login)) || 'ghost', bot: !!a && a.__typename === 'Bot', isDraft: n.isDraft === true, createdAt: n.createdAt, updatedAt: n.updatedAt,
  };
}

/**
 * A person or a team who can be asked for a review: { kind, id, name }, by login or slug, `name` null when a person has
 * given none. Null for anything else: a bot, an account brought over from elsewhere, a team GitHub doesn't show him.
 */
function toReviewer(r) {
  if (r && r.__typename === 'User') return { kind: 'user', id: r.login, name: r.name || null };
  if (r && r.__typename === 'Team' && r.slug) return { kind: 'team', id: r.slug, name: r.teamName || null };
  return null;
}

function toPr(n) {
  const rollup = rollupOf(n);
  const repo = n.repository || {};
  return {
    id: n.id, url: n.url, number: n.number, title: n.title, repo: repo.nameWithOwner, account: '',
    state: n.state, author: (n.author && n.author.login) || null, origin: parseOrigin(n.body), canUpdateBranch: n.viewerCanUpdateBranch === true,
    isDraft: n.isDraft, createdAt: n.createdAt, updatedAt: n.updatedAt, headOid: n.headRefOid, mergeable: n.mergeable,
    mergeState: n.mergeStateStatus, reviewDecision: n.reviewDecision || null,
    checks: [
      ...normalizeChecks(nodesOf(rollup && rollup.contexts)),
      ...(hasMore(rollup) ? [rollup.tooMany ? { ...MORE_CHECKS, tooMany: true } : MORE_CHECKS] : []),
    ],
    reviews: nodesOf(n.reviews).filter(Boolean).map((r) => ({
      body: r.body || '', state: r.state || null, commitOid: (r.commit && r.commit.oid) || null, submittedAt: r.submittedAt,
    })),
    unresolvedThreads: nodesOf(n.reviewThreads).filter((t) => t && t.isResolved === false).length,
    asked: nodesOf(n.reviewRequests).map((r) => toReviewer(r && r.requestedReviewer)).filter(Boolean),
    canAsk: !!repo.viewerPermission && repo.viewerPermission !== 'READ',   // every other role may ask for a review
    mergeMethods: { squash: !!repo.squashMergeAllowed, merge: !!repo.mergeCommitAllowed, rebase: !!repo.rebaseMergeAllowed },
  };
}

const PAGE_KEEP = 30;
const REVIEW_STATES = ['APPROVED', 'CHANGES_REQUESTED', 'COMMENTED', 'DISMISSED'];   // a PENDING review is its author's draft
const loginOf = (a) => (a && a.login) || 'ghost';   // GitHub's name for a deleted account
const byTime = (a, b) => (Date.parse(a.at) || 0) - (Date.parse(b.at) || 0);

/**
 * One PR's page (note 520, "The PR page"): toPr plus its text, branches, size, the first commits, and the latest 30
 * comments and reviews together, oldest first. A review with no text and no line comments is left out of the timeline
 * but kept in reviewStates, which says who approved or asked for changes.
 */
function toPage(n) {
  const read = nodesOf(n.pageReviews).filter(Boolean);
  const reviews = read.filter((r) => REVIEW_STATES.includes(r.state));
  const commentItems = nodesOf(n.comments).filter(Boolean).map((c) => ({
    kind: 'comment', login: loginOf(c.author), at: c.createdAt, state: null, bodyHtml: c.bodyHTML || '', lines: [],
  }));
  const reviewItems = reviews.map((r) => ({
    kind: 'review', login: loginOf(r.author), at: r.submittedAt, state: r.state, bodyHtml: r.bodyHTML || '',
    lines: nodesOf(r.comments).filter(Boolean).map((l) => ({
      path: l.path, line: l.line != null ? l.line : l.originalLine, bodyHtml: l.bodyHTML || '',
    })),
  })).filter((r) => r.bodyHtml.trim() || r.lines.length);
  const timeline = [...commentItems, ...reviewItems].sort(byTime).slice(-PAGE_KEEP);
  // Reviews read and left out (drafts, and those with nothing to show) are not earlier comments on GitHub.
  const leftOut = read.length - reviewItems.length;
  const total = ((n.comments && n.comments.totalCount) || 0) + ((n.pageReviews && n.pageReviews.totalCount) || 0);
  return {
    ...toPr(n),
    bodyHtml: n.bodyHTML || '', createdAt: n.createdAt, mergedBy: (n.mergedBy && n.mergedBy.login) || null,
    base: n.baseRefName, head: n.headRefName, additions: n.additions, deletions: n.deletions, changedFiles: n.changedFiles,
    commits: {
      headlines: nodesOf(n.firstCommits).map((c) => c && c.commit && c.commit.messageHeadline).filter(Boolean),
      total: (n.firstCommits && n.firstCommits.totalCount) || 0,
    },
    timeline,
    earlier: Math.max(0, total - leftOut - timeline.length),
    reviewStates: reviews.map((r) => ({ login: loginOf(r.author), state: r.state, at: r.submittedAt })).sort(byTime),
  };
}

const header = (headers, name) => {
  for (const k of Object.keys(headers || {})) if (k.toLowerCase() === name) return headers[k];
  return undefined;
};

function retryAfterMs(headers) {
  const v = Number(header(headers, 'retry-after'));
  return Number.isFinite(v) && v >= 0 && header(headers, 'retry-after') !== undefined ? v * 1000 : undefined;
}

/** The https address x-github-sso gives for authorizing the token for an organization, or undefined. */
function ssoUrlOf(headers) {
  const m = /(?:^|;)\s*url=([^;\s]+)/i.exec(String(header(headers, 'x-github-sso') || ''));
  return m && /^https:\/\//i.test(m[1]) ? m[1] : undefined;
}

const pad = (n) => String(n).padStart(2, '0');

/** A primary rate limit hit: wait until x-ratelimit-reset (epoch seconds), at least 5 s; 60 s when it's missing. */
function rateLimited(headers, now, status) {
  const reset = Number(header(headers, 'x-ratelimit-reset'));
  if (!Number.isFinite(reset) || header(headers, 'x-ratelimit-reset') === undefined) {
    return new GitHubError('rate', 'GitHub rate limit, retrying', { status, retryAfterMs: UNKNOWN_RATE_WAIT_MS });
  }
  const d = new Date(reset * 1000);
  return new GitHubError('rate', `GitHub rate limit, resuming at ${pad(d.getHours())}:${pad(d.getMinutes())}`,
    { status, retryAfterMs: Math.max(MIN_RATE_WAIT_MS, reset * 1000 - now()) });
}

const UNREADABLE = 'GitHub returned an unreadable response';

/**
 * An error in who is asked for a review, as for a sign-in that may not read an organization's teams, or in which workflow a
 * check is of. That is null in the answer, and is all it costs: the PR and the rest of the list stand.
 */
const SPARE = ['requestedReviewer', 'reviewRequests', 'workflowRun'];
const isSpare = (e) => !!e && Array.isArray(e.path) && e.path.some((p) => SPARE.includes(p));

/** GitHub's own words for a refusal by the REST API: the first error's, when the message says only that there is one. */
function refusalOf(status, json, msg) {
  if (status === 404) return 'GitHub finds no such PR, or this account may not ask for reviews on it';   // "Not Found", for both
  const first = json && Array.isArray(json.errors) ? json.errors[0] : null;
  const words = typeof first === 'string' ? first : first && first.message;
  return msg === 'Validation Failed' && words ? String(words) : msg;
}

function createClient({ request = defaultRequest, now = Date.now } = {}) {
  const noTeams = new Set();   // the tokens without the right to read teams, `read:org`

  /** One request's answer: { status, headers, json, msg }. Throws a GitHubError for no network, a sign-in refused or a limit. */
  async function exchange(token, body, at) {
    let res;
    try {
      res = await request(token, body, at);
    } catch (e) {
      throw new GitHubError('offline', (e && e.message) || 'network error');
    }
    const { status, headers, json } = res;
    const msg = (json && json.message) || `HTTP ${status}`;
    if (status === 401) throw new GitHubError('auth', msg, { status });
    if (status === 403 && String(header(headers, 'x-ratelimit-remaining')) === '0') throw rateLimited(headers, now, status);
    const after = retryAfterMs(headers);
    if (status === 429 || (status === 403 && (after !== undefined || /secondary rate limit/i.test(msg)))) {
      throw new GitHubError('throttle', msg, { status, retryAfterMs: after });
    }
    return { status, headers, json, msg };
  }

  /**
   * Sends one GraphQL body and returns its `data`, or throws a GitHubError. errorKind is the kind for a 200 with errors.
   * The repo tab's readings pass `sso` (errors with an x-github-sso address are kind 'sso', with ssoUrl) and `notFound`
   * (a path whose NOT_FOUND errors are only GitHub's way of saying null). The PRs panel's own readings pass neither.
   * With `perNode`, an error inside one of data.nodes makes that node null, and the others stand.
   */
  async function send(token, body, errorKind, how = {}) {
    const { sso = false, notFound = null, perNode = false } = how;
    const sent = noTeams.has(token) ? { ...body, query: body.query.replaceAll(TEAM, '') } : body;
    const { status, headers, json, msg } = await exchange(token, sent);
    if (status < 200 || status >= 300) throw new GitHubError('http', msg, { status });
    const errors = (json && Array.isArray(json.errors) ? json.errors : []).filter((e) => !isSpare(e));
    if (errors.some((e) => e && e.type === 'RATE_LIMITED')) throw rateLimited(headers, now, status);
    // For a right the token lacks GitHub refuses the whole answer, as soon as one PR in it has a team asked: again, without teams.
    if (sent.query.includes(TEAM) && errors.some((e) => e && e.type === 'INSUFFICIENT_SCOPES')) {
      noTeams.add(token);
      return send(token, body, errorKind, how);
    }
    if (errors.length) {
      const message = String(errors[0].message || 'GitHub returned an error');
      const ssoUrl = sso ? ssoUrlOf(headers) : undefined;
      if (ssoUrl) throw new GitHubError('sso', message, { status, ssoUrl });
      const onlyNull = notFound && json.data && typeof json.data === 'object'
        && errors.every((e) => e && e.type === 'NOT_FOUND' && Array.isArray(e.path) && e.path.join('.') === notFound);
      const inNodes = perNode && json.data && Array.isArray(json.data.nodes)
        && errors.every((e) => e && Array.isArray(e.path) && e.path[0] === 'nodes' && Number.isInteger(e.path[1]));
      if (inNodes) for (const e of errors) json.data.nodes[e.path[1]] = null;
      else if (!onlyNull) throw new GitHubError(errorKind, message, { status });
    }
    if (!json || typeof json.data !== 'object' || json.data === null) {
      throw new GitHubError('http', UNREADABLE, { status });
    }
    return json.data;
  }

  /**
   * Asks `reviewer` for a review (POST) or takes the request back (DELETE), by the REST API: GraphQL can take one back only
   * by giving the whole list anew. Returns who is asked now. A refusal is kind 'refused'.
   */
  async function changeRequest(token, method, { repo, number, reviewer }) {
    const path = `/repos/${repo.split('/').map(encodeURIComponent).join('/')}/pulls/${number}/requested_reviewers`;
    const only = (kind) => (reviewer.kind === kind ? [reviewer.id] : []);
    const { status, json, msg } = await exchange(token, { reviewers: only('user'), team_reviewers: only('team') }, { method, path });
    if (status === 403 || status === 404 || status === 422) throw new GitHubError('refused', refusalOf(status, json, msg), { status });
    if (status < 200 || status >= 300) throw new GitHubError('http', msg, { status });
    if (!json || !Array.isArray(json.requested_reviewers)) throw new GitHubError('http', UNREADABLE, { status });
    return [
      ...json.requested_reviewers.filter((r) => r && r.type !== 'Bot').map((r) => ({ kind: 'user', id: r.login, name: null })),
      ...(json.requested_teams || []).filter(Boolean).map((t) => ({ kind: 'team', id: t.slug, name: t.name || null })),
    ];
  }

  /** Folds per-request rateLimit blocks: last remaining/resetAt, summed cost. */
  const addRate = (acc, rl) => (rl ? { remaining: rl.remaining, resetAt: rl.resetAt, cost: acc.cost + (rl.cost || 0) } : acc);
  const noRate = () => ({ remaining: 0, resetAt: '', cost: 0 });

  /**
   * Adds to each of `nodes`, PRs as GitHub gave them, the checks past its first 100, and returns `rate` with the cost added.
   * A list is read on by its own id, so a push meanwhile can't mix the checks of two commits. Checks that GitHub doesn't give
   * cost only themselves (toPr puts MORE_CHECKS in their place); a limit or no network is thrown.
   */
  async function readRest(token, nodes, rate = noRate()) {
    let total = rate;
    let lists = nodes.map(rollupOf).filter(hasMore);
    for (let page = 1; lists.length && page < CHECK_PAGES; page++) {
      const read = [];
      // GitHub names the same place alike for every list, so a page takes one request.
      for (const after of new Set(lists.map((l) => l.contexts.pageInfo.endCursor))) {
        const some = lists.filter((l) => l.contexts.pageInfo.endCursor === after);
        let data;
        try {
          data = await send(token, { query: CHECKS_QUERY, variables: { ids: some.map((l) => l.id), after } }, 'partial', { perNode: true });
        } catch (e) {
          if (e.kind === 'partial' || e.kind === 'http') continue;
          throw e;
        }
        const byId = new Map(nodesOf(data).filter((n) => n && n.id).map((n) => [n.id, n.contexts]));
        for (const l of some.filter((x) => byId.has(x.id))) {
          const next = byId.get(l.id);
          l.contexts = { ...next, nodes: [...l.contexts.nodes, ...next.nodes] };
          read.push(l);
        }
        total = addRate(total, data.rateLimit);
      }
      lists = read.filter(hasMore);
    }
    for (const l of lists) l.tooMany = true;
    return total;
  }

  /**
   * Sets `whyBlocked` on each of `prs` whose row would say "blocked", and returns `rate` with the cost added. One that
   * GitHub won't show the rules of keeps null, and its row says "blocked" as before; a limit or no network is thrown.
   */
  async function explain(token, prs, rate = noRate()) {
    const asked = prs.filter((p) => p.mergeState === 'BLOCKED' && p.reviewDecision !== 'REVIEW_REQUIRED' && rowState(p).rule === 8);
    if (!asked.length) return rate;
    let data;
    try {
      data = await send(token, { query: WHY_QUERY, variables: { ids: asked.map((p) => p.id) } }, 'partial', { perNode: true });
    } catch (e) {
      if (e.kind === 'partial') return rate;
      throw e;
    }
    const byId = new Map(nodesOf(data).filter((n) => n && n.id).map((n) => [n.id, n]));
    for (const p of asked) p.whyBlocked = whyBlocked(p, byId.get(p.id));
    return addRate(rate, data.rateLimit);
  }

  /** The PRs of one request, with all their checks and why each blocked one is; one that GitHub no longer shows is left out. */
  async function readBatch(token, ids, how) {
    const data = await send(token, { query: DETAIL_QUERY, variables: { ids } }, 'partial', how);
    const found = nodesOf(data).filter((n) => n && n.id);
    const rate = await readRest(token, found, addRate(noRate(), data.rateLimit));
    const prs = found.map((n) => toPr(n));
    return { prs, rateLimit: await explain(token, prs, rate) };
  }

  /**
   * The PRs with these ids, in the order of the ids. GitHub gives up on a query after some 10 s, and 30 PRs of a busy repo in
   * one take about that; a few to a request, side by side, take a third of it. `how` is as for send.
   */
  async function readPrs(token, ids, how) {
    const batches = [];
    for (let i = 0; i < ids.length; i += BATCH) batches.push(ids.slice(i, i + BATCH));
    const prs = [];
    let rateLimit = noRate();
    for (let i = 0; i < batches.length; i += SIDE) {
      for (const read of await Promise.all(batches.slice(i, i + SIDE).map((some) => readBatch(token, some, how)))) {
        prs.push(...read.prs);
        rateLimit = addRate(rateLimit, read.rateLimit);
      }
    }
    return { prs, rateLimit };
  }

  /** Every page of a search, MAX_PAGES at most: the nodes found, how many match in all, and the rate. */
  async function searchAll(token, query, q) {
    const nodes = [];
    let rateLimit = noRate(), after = null, total = 0;
    for (let page = 0; page < MAX_PAGES; page++) {
      const data = await send(token, { query, variables: after ? { q, after } : { q } }, 'partial');
      const search = data.search || {};
      nodes.push(...nodesOf(search).filter(Boolean));
      total = search.issueCount || 0;
      rateLimit = addRate(rateLimit, data.rateLimit);
      const info = search.pageInfo || {};
      if (!info.hasNextPage || !info.endCursor) break;
      after = info.endCursor;
    }
    return { nodes, total, rateLimit };
  }

  return {
    async listPrs(token) {
      const r = await searchAll(token, LIST_QUERY, SEARCH);
      return { items: r.nodes.filter((n) => n.id).map(toListItem), rateLimit: r.rateLimit };
    },

    /** The open PRs that ask for his review: `named`, by name, `all`, his teams' too, and how many of these weren't read. */
    async reviewRequests(token) {
      const named = await searchAll(token, REQUESTS_QUERY, REQUESTED_BY_NAME);
      const all = await searchAll(token, REQUESTS_QUERY, REQUESTED);
      const read = (r) => r.nodes.filter((n) => n.url).map(toRequest);
      return { named: read(named), all: read(all), more: Math.max(0, all.total - all.nodes.length) };
    },

    detailPrs: (token, ids) => readPrs(token, ids),

    async prByUrl(token, url) {
      const data = await send(token, { query: URL_QUERY, variables: { url } }, 'partial');
      const n = data.resource;
      if (!(n && n.id && n.number !== undefined)) return null;
      await readRest(token, [n]);
      const pr = toPr(n);
      await explain(token, [pr]);
      return pr;
    },

    /** A repo's open PRs for its tab: the one updated last first, 30 at most, and how many are open; into `base` alone when given. */
    async repoPulls(token, { owner, name, base }) {
      const variables = typeof base === 'string' ? { owner, name, base } : { owner, name };
      const data = await send(token, { query: REPO_PULLS_QUERY, variables }, 'partial', { sso: true });
      const open = (data.repository && data.repository.pullRequests) || {};
      const ids = nodesOf(open).filter((n) => n && n.id).map((n) => n.id);
      const prs = (await readPrs(token, ids, { sso: true })).prs.filter((p) => p.state === 'OPEN');
      return { prs, total: (open.totalCount || 0) - (ids.length - prs.length) };   // less those merged or closed in between
    },

    /** Where a repo's open PRs go: the branches the 100 most recently updated go into, the most first (ties by name), and how many are open. */
    async repoBases(token, { owner, name }) {
      const data = await send(token, { query: REPO_BASES_QUERY, variables: { owner, name } }, 'partial', { sso: true });
      const open = (data.repository && data.repository.pullRequests) || {};
      const counts = new Map();
      for (const n of nodesOf(open)) if (n && typeof n.baseRefName === 'string') counts.set(n.baseRefName, (counts.get(n.baseRefName) || 0) + 1);
      const bases = [...counts].map(([name, count]) => ({ name, count }))
        .sort((a, b) => b.count - a.count || (a.name < b.name ? -1 : a.name > b.name ? 1 : 0));
      return { bases, total: open.totalCount || 0 };
    },

    /** One PR's page for the repo's tab, or null when the repo has no PR of that number. */
    async pullPage(token, { owner, name, number }) {
      const data = await send(token, { query: PULL_PAGE_QUERY, variables: { owner, name, number } }, 'partial',
        { sso: true, notFound: 'repository.pullRequest' });
      const n = data.repository && data.repository.pullRequest;
      if (!(n && n.id)) return null;
      await readRest(token, [n]);
      const page = toPage(n);
      await explain(token, [page]);
      return page;
    },

    /** Whom he himself asked for a review on his last PRs in `repo`: people and teams, the latest first, each once. */
    async askedBefore(token, { repo }) {
      const data = await send(token, { query: ASKED_BEFORE_QUERY, variables: { q: `repo:${repo} is:pr author:@me sort:created-desc` } }, 'partial');
      const me = data.viewer && data.viewer.login;
      const asks = nodesOf(data.search).filter(Boolean).flatMap((n) => nodesOf(n.timelineItems).filter(Boolean).reverse());
      const list = asks.filter((a) => a.actor && a.actor.login === me).map((a) => toReviewer(a.requestedReviewer)).filter(Boolean);
      const seen = new Set();
      return list.filter((r) => !seen.has(`${r.kind} ${r.id}`) && seen.add(`${r.kind} ${r.id}`));
    },

    /** The people of a repo who can be asked for a review, by a part of a name or a login: eight, and how many match. */
    async findPeople(token, { owner, name, text }) {
      const data = await send(token, { query: PEOPLE_QUERY, variables: { owner, name, text } }, 'partial');
      const found = (data.repository && data.repository.assignableUsers) || {};
      const people = nodesOf(found).filter(Boolean).map((n) => ({ kind: 'user', id: n.login, name: n.name || null }));
      return { people, total: found.totalCount || 0 };
    },

    /** The teams that can read a repo, by a part of their name; none for a person's own repo. */
    async findTeams(token, { owner, name, text }) {
      const data = await send(token, { query: TEAMS_QUERY, variables: { owner, name, text } }, 'partial');
      const repo = `${owner}/${name}`.toLowerCase();
      const has = (t) => nodesOf(t.repositories).some((r) => r && r.nameWithOwner.toLowerCase() === repo);
      return nodesOf(data.repositoryOwner && data.repositoryOwner.teams).filter((t) => t && has(t)).map((t) => ({ kind: 'team', id: t.slug, name: t.name || null }));
    },

    /** Asks a person or a team for a review: GitHub tells them at once. Returns who is asked now. */
    requestReview: (token, spec) => changeRequest(token, 'POST', spec),

    /** Takes a request for a review back. Returns who is asked now. */
    takeBackRequest: (token, spec) => changeRequest(token, 'DELETE', spec),

    async merge(token, { id, method, expectedHeadOid }) {
      const input = { pullRequestId: id, mergeMethod: method, expectedHeadOid };
      await send(token, { query: MERGE_QUERY, variables: { input } }, 'refused');
    },

    /** GitHub's "Update branch": merge the base into the PR branch, refused if the head moved past expectedHeadOid. */
    async updateBranch(token, { id, expectedHeadOid }) {
      const input = { pullRequestId: id, expectedHeadOid, updateMethod: 'MERGE' };
      await send(token, { query: UPDATE_QUERY, variables: { input } }, 'refused');
    },
  };
}

module.exports = { createClient, GitHubError, normalizeChecks, defaultRequest };
