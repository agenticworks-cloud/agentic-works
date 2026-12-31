'use strict';
// GitHub's REST API, the few calls Gannet makes: the repos an account can reach, a folder's entries, a file's bytes, a
// repo's branches. Errors are sorted into kinds the tree can act on; none of them ever carries the token.
const { isBranch } = require('./branchStore.js');

const API = 'https://api.github.com';
const LISTING_LIMIT = 1000;   // GitHub's contents API returns at most this many entries for a folder
const NO_BRANCH = new Set([404, 409, 422]);   // a branch's commit asked for: no such repo, an empty one, no such branch

class GitHubError extends Error {
  constructor(kind, status, message, extra = {}) {
    super(message);
    this.name = 'GitHubError';
    this.kind = kind;   // 'auth' | 'sso' | 'rate' | 'notFound' | 'empty' | 'other'
    this.status = status;
    Object.assign(this, extra);
  }
}

/** Each '/'-separated segment percent-encoded, so names with spaces, '#', '?', '%' or non-ASCII survive. */
function encodePath(path) {
  return String(path || '').split('/').map(encodeURIComponent).join('/');
}

function scrub(text, token) {
  return token ? String(text).split(token).join('***') : String(text);
}

async function toError(res, token) {
  let message = '';
  try { const body = await res.json(); message = body && body.message ? String(body.message) : ''; } catch { /* no body */ }
  message = scrub(message || `GitHub answered ${res.status}`, token);
  const sso = res.headers.get('x-github-sso');
  if (res.status === 403 && sso) {
    const m = /url=(\S+)/.exec(sso);
    return new GitHubError('sso', 403, message, m ? { ssoUrl: m[1] } : {});
  }
  // the hour's calls used up; or too much at once (the secondary limit), a 403 or a 429 with calls left, which its words
  // or a time to come back tell from a refusal
  const used = res.headers.get('x-ratelimit-remaining') === '0', after = res.headers.get('retry-after');
  if (res.status === 429 || (res.status === 403 && (used || after || /secondary rate limit/i.test(message)))) {
    const at = used ? Number(res.headers.get('x-ratelimit-reset')) * 1000 : after ? Date.now() + Number(after) * 1000 : 0;
    return new GitHubError('rate', res.status, message, at ? { retryAt: new Date(at) } : {});
  }
  const kind = { 401: 'auth', 404: 'notFound', 409: 'empty' }[res.status] || 'other';
  return new GitHubError(kind, res.status, message);
}

function nextLink(res) {
  const link = res.headers.get('link');
  if (!link) return null;
  const m = /<([^>]+)>;\s*rel="next"/.exec(link);
  return m ? m[1] : null;
}

const mapRepo = (r) => ({
  fullName: r.full_name, owner: r.owner && r.owner.login, name: r.name, private: !!r.private, archived: !!r.archived,
  defaultBranch: r.default_branch, htmlUrl: r.html_url, cloneUrl: r.clone_url,
});
const ORDER = { dir: 0, file: 1, symlink: 1, submodule: 1 };
// GitHub lists a submodule inside a folder as type "file" with no download_url; only fetching it says "submodule"
const typeOf = (e) => (e.type === 'file' && e.download_url === null ? 'submodule' : e.type);
const mapEntry = (e) => ({ name: e.name, path: e.path, type: typeOf(e), size: e.size || 0, htmlUrl: e.html_url || '' });

function createClient({ fetch, token }) {
  /** One GET, with the token `t`. With `etag`, GitHub is asked for anything but that, and its 304 is an answer too. */
  async function ask(t, url, accept, etag) {
    let res;
    try {
      res = await fetch(url, { headers: { Authorization: 'Bearer ' + t, Accept: accept, 'X-GitHub-Api-Version': '2022-11-28', 'User-Agent': 'gannet', ...(etag ? { 'If-None-Match': etag } : {}) } });
    } catch (e) {
      throw new GitHubError('other', 0, scrub(`Could not reach GitHub: ${e.message}`, t));
    }
    if (!res.ok && !(etag && res.status === 304)) throw await toError(res, t);
    return res;
  }

  /** ask() with the account's token. If GitHub refuses it, once more with the one there is now, if that is another. */
  async function get(url, accept = 'application/vnd.github+json', etag = '') {
    const t = await token();
    try { return await ask(t, url, accept, etag); } catch (e) {
      const another = e.kind === 'auth' ? await token(t) : t;
      if (another === t) throw e;
      return ask(another, url, accept, etag);
    }
  }

  const repoUrl = (owner, repo) => `${API}/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}`;

  return {
    /** One repo, with its default branch. */
    async getRepo(owner, repo) {
      return mapRepo(await (await get(repoUrl(owner, repo))).json());
    },
    /** Whether the repo has a branch named exactly `name`: false on a 404, or when GitHub answers with another name (a rename). */
    async hasBranch(owner, repo, name) {
      try {
        const body = await (await get(`${repoUrl(owner, repo)}/branches/${encodePath(name)}`)).json();
        return !!body && body.name === name;
      } catch (e) {
        if (e.kind === 'notFound') return false;
        throw e;
      }
    },
    /**
     * The branch's newest commit, or null when GitHub has no such branch (or repo). Asked with `have`, the newest one known
     * here, and nothing newer is a 304, which GitHub doesn't count.
     */
    async branchTip(owner, repo, name, have = '') {
      let res;
      try {
        res = await get(`${repoUrl(owner, repo)}/commits/heads/${encodePath(name)}`, 'application/vnd.github.sha', have && `"${have}"`);
      } catch (e) {
        if (NO_BRANCH.has(e.status)) return null;
        throw e;
      }
      if (res.status === 304) return have;
      const sha = (await res.text()).trim();
      if (!/^[0-9a-f]{40}$/.test(sha)) throw new GitHubError('other', res.status, 'GitHub answered with no commit');
      return sha;
    },
    /**
     * How many commits `head` has that `base` hasn't, or null when GitHub doesn't know one of the two. The second page of
     * one commit each is asked: the first carries every changed file.
     */
    async commitsAhead(owner, repo, base, head) {
      try {
        const { ahead_by: ahead } = await (await get(`${repoUrl(owner, repo)}/compare/${base}...${head}?per_page=1&page=2`)).json();
        return Number.isInteger(ahead) ? ahead : null;
      } catch (e) {
        if (e.kind === 'notFound') return null;
        throw e;
      }
    },
    /** The repo's branches in GitHub's order, page after page up to `max`: the names git accepts only (isBranch). */
    async listBranches(owner, repo, { max = 1000 } = {}) {
      const out = [];
      let url = `${repoUrl(owner, repo)}/branches?per_page=100`;
      while (url && out.length < max) {
        const res = await get(url);
        for (const b of await res.json()) if (b && isBranch(b.name)) out.push(b.name);
        url = nextLink(res);
      }
      return out.slice(0, max);
    },
    /** The branch's newest commits, newest first: { sha, headline (the message's first line), login (or null), name, at, url }. */
    async listCommits(owner, repo, branch, { perPage = 30 } = {}) {
      const list = await (await get(`${repoUrl(owner, repo)}/commits?sha=${encodeURIComponent(branch)}&per_page=${perPage}`)).json();
      return list.map((c) => ({
        sha: c.sha, headline: String((c.commit && c.commit.message) || '').split(/\r?\n/)[0],
        login: (c.author && c.author.login) || null, name: (c.commit && c.commit.author && c.commit.author.name) || '',
        at: c.commit && c.commit.committer && c.commit.committer.date, url: c.html_url,
      }));
    },
    /**
     * One commit: { sha, headline, rest (the message after its first line, trimmed), login (or null), name, at, url,
     * additions, deletions, files: [{ path, additions, deletions }], filesMore }. `files` is GitHub's first page of them,
     * and `filesMore` says it has a next.
     */
    async getCommit(owner, repo, sha) {
      const res = await get(`${repoUrl(owner, repo)}/commits/${encodeURIComponent(sha)}`);
      const c = await res.json();
      const lines = String((c.commit && c.commit.message) || '').split(/\r?\n/);
      const num = (n) => (Number.isFinite(n) ? n : 0);
      return {
        sha: c.sha, headline: lines[0], rest: lines.slice(1).join('\n').replace(/^\s*\n/, '').trimEnd(),
        login: (c.author && c.author.login) || null, name: (c.commit && c.commit.author && c.commit.author.name) || '',
        at: c.commit && c.commit.committer && c.commit.committer.date, url: c.html_url,
        additions: num(c.stats && c.stats.additions), deletions: num(c.stats && c.stats.deletions),
        files: (Array.isArray(c.files) ? c.files : []).map((f) => ({ path: f.filename, additions: num(f.additions), deletions: num(f.deletions) })),
        filesMore: !!nextLink(res),
      };
    },
    /** The PRs a commit is in: [{ number, url, merged, base }]. */
    async commitPulls(owner, repo, sha) {
      const list = await (await get(`${repoUrl(owner, repo)}/commits/${encodeURIComponent(sha)}/pulls`)).json();
      return list.map((p) => ({ number: p.number, url: p.html_url, merged: p.merged_at != null, base: p.base && p.base.ref }));
    },
    async listRepos({ sort = 'full_name', max = Infinity } = {}) {
      const out = [];
      let url = `${API}/user/repos?affiliation=owner,collaborator,organization_member&per_page=100&sort=${sort}`;
      while (url && out.length < max) {
        const res = await get(url);
        for (const r of await res.json()) out.push(mapRepo(r));
        url = nextLink(res);
      }
      return out.slice(0, max);
    },
    /** The logins of the organizations the account belongs to, every page. */
    async listOrgs() {
      const out = [];
      let url = `${API}/user/orgs?per_page=100`;
      while (url) {
        const res = await get(url);
        for (const o of await res.json()) if (o && o.login) out.push(o.login);
        url = nextLink(res);
      }
      return out;
    },
    async listDir(owner, repo, path) {
      let res;
      try {
        res = await get(`${API}/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/contents/${encodePath(path)}`);
      } catch (e) {
        // an empty repo's root answers 404 "This repository is empty." (409 elsewhere)
        if (!path && e.kind === 'notFound' && /repository is empty/i.test(e.message)) e.kind = 'empty';
        throw e;
      }
      const body = await res.json();
      const list = Array.isArray(body) ? body : [body];
      const entries = list.map(mapEntry).sort((a, b) => (ORDER[a.type] - ORDER[b.type]) || (a.name < b.name ? -1 : a.name > b.name ? 1 : 0));
      return { entries, truncated: list.length >= LISTING_LIMIT };
    },
    async readFile(owner, repo, path) {
      const res = await get(`${API}/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/contents/${encodePath(path)}`, 'application/vnd.github.raw');
      return new Uint8Array(await res.arrayBuffer());
    },
  };
}

/** A GitHub error in the words a tab shows: { kind, message, url? }. `repo` is 'owner/name'; `account` is the login reading it. */
function wordsOf(e, { repo, account }) {
  const owner = String(repo).split('/')[0];
  switch (e && e.kind) {
    case 'auth': return { kind: 'noLogin', message: `This tab reads GitHub with gh. Sign in with \`gh auth login\` as ${account}.` };
    case 'sso': return { kind: 'sso', message: `${owner} needs SSO authorization.`, url: e.ssoUrl };
    case 'rate': {
      const at = e.retryAt instanceof Date && !isNaN(e.retryAt) ? e.retryAt.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }) : null;
      return { kind: 'rate', message: at ? `GitHub's limit is used up; it resets at ${at}.` : "GitHub's limit is used up; try again later." };
    }
    case 'empty': return { kind: 'empty', message: `${repo} has no commits yet.` };
    case 'notFound': return { kind: 'notFound', message: `GitHub has no ${repo} that ${account} can read.` };
    default: return { kind: 'other', message: e && e.message ? String(e.message) : 'GitHub could not be read.' };
  }
}

module.exports = { createClient, GitHubError, encodePath, wordsOf, LISTING_LIMIT };
