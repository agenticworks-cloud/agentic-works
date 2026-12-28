'use strict';
// GitHub GraphQL client (design 530, "The query" and "Polling"): the list query, the detail query, merge, branch update, and
// error mapping (a primary rate limit is kind 'rate', which the poller waits out). Also the two readings of a repo's tab
// (note 520): its open PRs and one PR's page. Every HTTP call goes through one injectable request(token, body).
const https = require('node:https');
const { parseOrigin } = require('./origin');
const { rowState } = require('./model');
const { whyBlocked, WHY_FIELDS } = require('./whyBlocked');

const ENDPOINT = 'https://api.github.com/graphql';
const SEARCH = 'is:pr is:open author:@me archived:false';
const PAGE = 50;
const MAX_PAGES = 4;
const BATCH = 20;
const TIMEOUT_MS = 20000;
const RATE = 'rateLimit { remaining resetAt cost }';
const MIN_RATE_WAIT_MS = 5000;
const UNKNOWN_RATE_WAIT_MS = 60000;
// Stands in for checks past the first 50: kestrel can't see them, so the PR counts as still running.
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

const DETAIL_FIELDS = `
  id number title body url isDraft createdAt updatedAt state author { login } viewerCanUpdateBranch
  repository { nameWithOwner squashMergeAllowed mergeCommitAllowed rebaseMergeAllowed }
  mergeable mergeStateStatus reviewDecision headRefOid
  commits(last: 1) { nodes { commit { statusCheckRollup { contexts(first: 50) { pageInfo { hasNextPage } nodes {
    __typename
    ... on CheckRun { name status conclusion }
    ... on StatusContext { context state }
  } } } } } }
  reviews(last: 20) { nodes { author { login } body state commit { oid } submittedAt } }
  reviewThreads(first: 50) { nodes { isResolved comments(first: 1) { nodes { author { login } } } } }`;

const DETAIL_QUERY = `query($ids: [ID!]!) {
  nodes(ids: $ids) { ... on PullRequest {${DETAIL_FIELDS} } }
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

// A repo's tab (note 520): its open PRs, the one updated last first, and one PR's page.
const REPO_PULLS_QUERY = `query($owner: String!, $name: String!, $base: String) {
  repository(owner: $owner, name: $name) {
    pullRequests(states: OPEN, baseRefName: $base, first: 30, orderBy: { field: UPDATED_AT, direction: DESC }) {
      totalCount
      nodes {${DETAIL_FIELDS} }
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

/** POSTs a GraphQL body. Rejects only on network errors and timeouts; HTTP statuses resolve. */
function defaultRequest(token, body) {
  return new Promise((resolve, reject) => {
    const payload = JSON.stringify(body);
    const req = https.request(ENDPOINT, {
      method: 'POST',
      headers: {
        Authorization: `bearer ${token}`,
        'User-Agent': 'kestrel',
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

/** A CheckRun node -> { name, state }; a StatusContext node -> { name, state, commitStatus: true }. */
function normalizeChecks(contexts) {
  const FAILED_RUN = ['FAILURE', 'TIMED_OUT', 'CANCELLED', 'ACTION_REQUIRED', 'STARTUP_FAILURE'];
  return (contexts || []).filter(Boolean).map((c) => {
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

function toListItem(n) {
  const commit = nodesOf(n.commits)[0];
  const rollup = commit && commit.commit && commit.commit.statusCheckRollup;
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

function toPr(n) {
  const commit = nodesOf(n.commits)[0];
  const rollup = commit && commit.commit && commit.commit.statusCheckRollup;
  const repo = n.repository || {};
  return {
    id: n.id, url: n.url, number: n.number, title: n.title, repo: repo.nameWithOwner, account: '',
    state: n.state, author: (n.author && n.author.login) || null, origin: parseOrigin(n.body), canUpdateBranch: n.viewerCanUpdateBranch === true,
    isDraft: n.isDraft, createdAt: n.createdAt, updatedAt: n.updatedAt, headOid: n.headRefOid, mergeable: n.mergeable,
    mergeState: n.mergeStateStatus, reviewDecision: n.reviewDecision || null,
    checks: [
      ...normalizeChecks(nodesOf(rollup && rollup.contexts)),
      ...(rollup && rollup.contexts && rollup.contexts.pageInfo && rollup.contexts.pageInfo.hasNextPage ? [MORE_CHECKS] : []),
    ],
    reviews: nodesOf(n.reviews).filter(Boolean).map((r) => ({
      body: r.body || '', state: r.state || null, commitOid: (r.commit && r.commit.oid) || null, submittedAt: r.submittedAt,
    })),
    unresolvedThreads: nodesOf(n.reviewThreads).filter((t) => t && t.isResolved === false).length,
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

function createClient({ request = defaultRequest, now = Date.now } = {}) {
  /**
   * Sends one body and returns its `data`, or throws a GitHubError. errorKind is the kind for a 200 with errors. The
   * repo tab's readings pass `sso` (errors with an x-github-sso address are kind 'sso', with ssoUrl) and `notFound`
   * (a path whose NOT_FOUND errors are only GitHub's way of saying null). The PRs panel's own readings pass neither.
   * With `perNode`, an error inside one of data.nodes makes that node null, and the others stand.
   */
  async function send(token, body, errorKind, { sso = false, notFound = null, perNode = false } = {}) {
    let res;
    try {
      res = await request(token, body);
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
    if (status < 200 || status >= 300) throw new GitHubError('http', msg, { status });
    if (json && Array.isArray(json.errors) && json.errors.some((e) => e && e.type === 'RATE_LIMITED')) {
      throw rateLimited(headers, now, status);
    }
    if (json && Array.isArray(json.errors) && json.errors.length) {
      const message = String(json.errors[0].message || 'GitHub returned an error');
      const ssoUrl = sso ? ssoUrlOf(headers) : undefined;
      if (ssoUrl) throw new GitHubError('sso', message, { status, ssoUrl });
      const onlyNull = notFound && json.data && typeof json.data === 'object'
        && json.errors.every((e) => e && e.type === 'NOT_FOUND' && Array.isArray(e.path) && e.path.join('.') === notFound);
      const inNodes = perNode && json.data && Array.isArray(json.data.nodes)
        && json.errors.every((e) => e && Array.isArray(e.path) && e.path[0] === 'nodes' && Number.isInteger(e.path[1]));
      if (inNodes) for (const e of json.errors) json.data.nodes[e.path[1]] = null;
      else if (!onlyNull) throw new GitHubError(errorKind, message, { status });
    }
    if (!json || typeof json.data !== 'object' || json.data === null) {
      throw new GitHubError('http', 'GitHub returned an unreadable response', { status });
    }
    return json.data;
  }

  /** Folds per-request rateLimit blocks: last remaining/resetAt, summed cost. */
  const addRate = (acc, rl) => (rl ? { remaining: rl.remaining, resetAt: rl.resetAt, cost: acc.cost + (rl.cost || 0) } : acc);
  const noRate = () => ({ remaining: 0, resetAt: '', cost: 0 });

  /**
   * Sets `whyBlocked` on each of `prs` whose row would say "blocked", and returns `rate` with the cost added. One that
   * GitHub won't show the rules of keeps null, and its row says "blocked" as before; a limit or no network is thrown.
   */
  async function explain(token, prs, rate = noRate()) {
    const asked = prs.filter((p) => p.mergeState === 'BLOCKED' && p.reviewDecision !== 'REVIEW_REQUIRED' && rowState(p).rule === 8);
    let total = rate;
    for (let i = 0; i < asked.length; i += BATCH) {
      const some = asked.slice(i, i + BATCH);
      let data;
      try {
        data = await send(token, { query: WHY_QUERY, variables: { ids: some.map((p) => p.id) } }, 'partial', { perNode: true });
      } catch (e) {
        if (e.kind === 'partial') continue;
        throw e;
      }
      const byId = new Map(nodesOf(data).filter((n) => n && n.id).map((n) => [n.id, n]));
      for (const p of some) p.whyBlocked = whyBlocked(p, byId.get(p.id));
      total = addRate(total, data.rateLimit);
    }
    return total;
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

    async detailPrs(token, ids) {
      const prs = [];
      let rateLimit = noRate();
      for (let i = 0; i < ids.length; i += BATCH) {
        const data = await send(token, { query: DETAIL_QUERY, variables: { ids: ids.slice(i, i + BATCH) } }, 'partial');
        for (const n of data.nodes || []) if (n && n.id) prs.push(toPr(n));
        rateLimit = addRate(rateLimit, data.rateLimit);
      }
      return { prs, rateLimit: await explain(token, prs, rateLimit) };
    },

    async prByUrl(token, url) {
      const data = await send(token, { query: URL_QUERY, variables: { url } }, 'partial');
      const n = data.resource;
      if (!(n && n.id && n.number !== undefined)) return null;
      const pr = toPr(n);
      await explain(token, [pr]);
      return pr;
    },

    /** A repo's open PRs for its tab: the one updated last first, 30 at most, and how many are open; into `base` alone when given. */
    async repoPulls(token, { owner, name, base }) {
      const variables = typeof base === 'string' ? { owner, name, base } : { owner, name };
      const data = await send(token, { query: REPO_PULLS_QUERY, variables }, 'partial', { sso: true });
      const open = (data.repository && data.repository.pullRequests) || {};
      const prs = nodesOf(open).filter((n) => n && n.id).map((n) => toPr(n));
      await explain(token, prs);
      return { prs, total: open.totalCount || 0 };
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
      const page = toPage(n);
      await explain(token, [page]);
      return page;
    },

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
