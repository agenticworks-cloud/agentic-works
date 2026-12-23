'use strict';

// Publish's calls to GitHub's REST API: commit statuses, pulls, releases and their files, and a GitHub App's bot
// identity. No answer or a 5xx is tried again; a 4xx is not. No error carries a token, a header, a body or a query:
// only the method, the path and the status. Why: docs/notes/910-repo.going-public.md.

const { GitHubError } = require('../security-review/github');

const TRIES = 3;
const WAIT_MS = 5000;
const UPLOAD_SUFFIX = /\{\?name,label\}$/;

/**
 * @typedef {{ id: number, name: string, size: number, state: string, contentType: string }} Asset
 * @typedef {{ id: number, tag: string, name: string, body: string, draft: boolean, prerelease: boolean,
 *   uploadUrl: string, assets: Asset[] }} Release
 */

const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/** A release as GitHub gives it, in Publish's shape. */
function toRelease(r) {
  return {
    id: r.id, tag: r.tag_name, name: r.name, body: r.body, draft: r.draft, prerelease: r.prerelease,
    uploadUrl: r.upload_url,
    assets: (r.assets || []).map((a) => ({ id: a.id, name: a.name, size: a.size, state: a.state, contentType: a.content_type })),
  };
}

function makeApi({ token, repo, apiUrl = 'https://api.github.com', fetch = globalThis.fetch, sleep = wait }) {
  // The answer for any status below 500 (or the last 5xx); only a failure to get one at all, after every try, throws.
  async function send(method, url, { accept = 'application/vnd.github+json', contentType, body } = {}) {
    const path = new URL(url).pathname;
    const headers = { Authorization: `Bearer ${token}`, Accept: accept, 'X-GitHub-Api-Version': '2022-11-28' };
    if (contentType) headers['Content-Type'] = contentType;
    const init = { method, headers };
    if (body !== undefined) init.body = body;
    for (let attempt = 1; ; attempt++) {
      let res = null;
      try {
        res = await fetch(url, init);
      } catch {
        res = null;
      }
      if (res && res.status < 500) return { res, path };
      if (attempt >= TRIES) {
        const why = res ? res.status : 'no answer';
        throw new GitHubError(`GitHub ${method} ${path} failed (${why})`, res ? res.status : null);
      }
      await sleep(WAIT_MS);
    }
  }

  const fail = (method, path, res) => new GitHubError(`GitHub ${method} ${path} failed (${res.status})`, res.status);

  // A JSON call; `body` is sent as JSON. `allow` lists failing statuses that give null instead of an error.
  async function call(method, route, body, allow = []) {
    const opts = body === undefined ? {} : { contentType: 'application/json', body: JSON.stringify(body) };
    const { res, path } = await send(method, `${apiUrl}${route}`, opts);
    if (allow.includes(res.status)) return null;
    if (!res.ok) throw fail(method, path, res);
    try {
      return await res.json();
    } catch {
      throw new GitHubError(`GitHub ${method} ${path} failed (unreadable answer)`, res.status);
    }
  }

  async function statusOf(sha, context) {
    const data = await call('GET', `/repos/${repo}/commits/${sha}/status`);
    const hit = (data.statuses || []).find((s) => s.context === context);
    return hit ? { state: hit.state, description: hit.description } : null;
  }

  async function getPull(n) {
    const p = await call('GET', `/repos/${repo}/pulls/${n}`);
    return { merged: Boolean(p.merged), mergeCommitSha: p.merge_commit_sha || null };
  }

  async function releaseByTag(tag) {
    const r = await call('GET', `/repos/${repo}/releases/tags/${encodeURIComponent(tag)}`, undefined, [404]);
    return r ? toRelease(r) : null;
  }

  async function releases() {
    const all = [];
    for (let page = 1; ; page++) {
      const list = await call('GET', `/repos/${repo}/releases?per_page=100&page=${page}`);
      all.push(...list.map(toRelease));
      if (list.length < 100) return all;
    }
  }

  async function createRelease({ tag, name, body, prerelease }) {
    const r = await call('POST', `/repos/${repo}/releases`, { tag_name: tag, name, body, prerelease, draft: true });
    return toRelease(r);
  }

  async function publishRelease(id) {
    await call('PATCH', `/repos/${repo}/releases/${id}`, { draft: false });
  }

  async function download(assetId) {
    const { res, path } = await send('GET', `${apiUrl}/repos/${repo}/releases/assets/${assetId}`, {
      accept: 'application/octet-stream',
    });
    if (!res.ok) throw fail('GET', path, res);
    return Buffer.from(await res.arrayBuffer());
  }

  async function upload(release, { name, contentType, data }) {
    const url = `${release.uploadUrl.replace(UPLOAD_SUFFIX, '')}?name=${encodeURIComponent(name)}`;
    const { res, path } = await send('POST', url, { contentType, body: data });
    if (!res.ok) throw fail('POST', path, res);
  }

  async function deleteAsset(id) {
    const { res, path } = await send('DELETE', `${apiUrl}/repos/${repo}/releases/assets/${id}`);
    if (!res.ok) throw fail('DELETE', path, res);
  }

  async function botUser(slug) {
    const bot = `${slug}[bot]`;
    const u = await call('GET', `/users/${encodeURIComponent(bot)}`);
    return { name: bot, email: `${u.id}+${bot}@users.noreply.github.com` };
  }

  return {
    statusOf, getPull, releaseByTag, releases, createRelease, publishRelease, download, upload, deleteAsset, botUser,
  };
}

module.exports = { makeApi };
