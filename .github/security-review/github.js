'use strict';

// Every call the review and the merge job make to GitHub, and GitHub's OIDC token. Nothing here logs, and no error
// carries a token, a URL's query or a response body: only the method, the route and the status.

const { MARKER } = require('./report');

const BOT = 'github-actions[bot]';
const STATUS_CONTEXT = 'Security review';
const AUDIENCE = 'https://api.anthropic.com';

class GitHubError extends Error {
  constructor(message, status) {
    super(message);
    this.name = 'GitHubError';
    this.status = status;
  }
}

function isOurs(c) {
  if (!c || !c.user || c.user.login !== BOT) return false;
  return typeof c.body === 'string' && c.body.startsWith(MARKER);
}

function makeGitHub({ token, repo, apiUrl = 'https://api.github.com', fetch = globalThis.fetch }) {
  // The answer for any HTTP status; only a failure to get one throws.
  async function send(method, route, body) {
    const headers = {
      Authorization: `Bearer ${token}`,
      Accept: 'application/vnd.github+json',
      'X-GitHub-Api-Version': '2022-11-28',
    };
    const init = { method, headers };
    if (body !== undefined) {
      headers['Content-Type'] = 'application/json';
      init.body = JSON.stringify(body);
    }
    try {
      return await fetch(`${apiUrl}${route}`, init);
    } catch {
      throw new GitHubError(`GitHub ${method} ${route} failed (no answer)`, null);
    }
  }

  async function call(method, route, body) {
    const res = await send(method, route, body);
    if (!res.ok) throw new GitHubError(`GitHub ${method} ${route} failed (${res.status})`, res.status);
    try {
      return await res.json();
    } catch {
      throw new GitHubError(`GitHub ${method} ${route} failed (unreadable answer)`, res.status);
    }
  }

  async function getPull(n) {
    const p = await call('GET', `/repos/${repo}/pulls/${n}`);
    const head = p.head || {};
    return {
      number: p.number, state: p.state, draft: p.draft, merged: p.merged, title: p.title, body: p.body,
      headSha: head.sha, headRepo: head.repo ? head.repo.full_name : null, headRef: head.ref,
      baseRef: (p.base || {}).ref, author: (p.user || {}).login ?? null,
    };
  }

  async function getComment(n) {
    for (let page = 1; ; page++) {
      const list = await call('GET', `/repos/${repo}/issues/${n}/comments?per_page=100&page=${page}`);
      const ours = list.find(isOurs);
      if (ours) return { id: ours.id, body: ours.body };
      if (list.length < 100) return null;
    }
  }

  async function upsertComment(n, body) {
    const ours = await getComment(n);
    if (ours) await call('PATCH', `/repos/${repo}/issues/comments/${ours.id}`, { body });
    else await call('POST', `/repos/${repo}/issues/${n}/comments`, { body });
  }

  async function setStatus(sha, state, description, targetUrl, context = STATUS_CONTEXT) {
    await call('POST', `/repos/${repo}/statuses/${sha}`, {
      state, context, description: Array.from(description).slice(0, 140).join(''),
      target_url: targetUrl,
    });
  }

  async function latestCheckRun(sha, name) {
    const route = `/repos/${repo}/commits/${sha}/check-runs?check_name=${encodeURIComponent(name)}&filter=latest`;
    const runs = (await call('GET', route)).check_runs || [];
    if (runs.length === 0) return null;
    const newest = runs.reduce((a, b) => (b.id > a.id ? b : a));
    return { status: newest.status, conclusion: newest.conclusion };
  }

  async function merge(n, sha) {
    const res = await send('PUT', `/repos/${repo}/pulls/${n}/merge`, { merge_method: 'merge', sha });
    return { ok: res.ok, status: res.status };
  }

  return { getPull, getComment, upsertComment, setStatus, latestCheckRun, merge };
}

async function oidcToken({ url, requestToken, fetch = globalThis.fetch }) {
  const u = new URL(url);
  u.searchParams.set('audience', AUDIENCE);
  let res;
  try {
    const headers = { Authorization: `Bearer ${requestToken}`, Accept: 'application/json' };
    res = await fetch(u.toString(), { headers });
  } catch {
    throw new GitHubError('GitHub OIDC token request failed (no answer)', null);
  }
  if (!res.ok) throw new GitHubError(`GitHub OIDC token request failed (${res.status})`, res.status);
  let value;
  try {
    value = (await res.json()).value;
  } catch {
    value = undefined;
  }
  if (typeof value !== 'string' || value === '') {
    throw new GitHubError('GitHub OIDC token request gave no token', res.status);
  }
  return value;
}

function claimsForLog(jwt) {
  const out = { sub: null, job_workflow_ref: null, aud: null };
  try {
    const claims = JSON.parse(Buffer.from(String(jwt).split('.')[1], 'base64url').toString('utf8'));
    if (claims === null || typeof claims !== 'object' || Array.isArray(claims)) return out;
    for (const k of Object.keys(out)) {
      if (Object.prototype.hasOwnProperty.call(claims, k) && claims[k] !== undefined) out[k] = claims[k];
    }
  } catch {
    return { sub: null, job_workflow_ref: null, aud: null };
  }
  return out;
}

module.exports = { makeGitHub, GitHubError, oidcToken, claimsForLog };
