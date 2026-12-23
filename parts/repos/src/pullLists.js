'use strict';
// The PR lists the repos' tabs read last (note 520, "The PR list"): one file per account and repo in the part's storage
// folder, with the lists of the branches read last, the latest first, so a tab draws the list it had at once, closed or
// reloaded, while it reads the list again. A list is checked as it is kept and as it is read back; a file that does not
// check counts as none, and the next list kept replaces it. No method throws.
const crypto = require('crypto');
const path = require('path');
const { isBranch } = require('./branchStore.js');

const VERSION = 1;
const ACCOUNT = /^[A-Za-z0-9][A-Za-z0-9-]*$/;
const REPO = /^[A-Za-z0-9-]+\/[A-Za-z0-9._-]+$/;
const FILE = /^[0-9a-f]{32}\.json$/;
const MAX_PULLS = 100;
const MAX_CHOICES = 200;

const isCount = (n, least = 0) => Number.isInteger(n) && n >= least;
const isText = (s) => typeof s === 'string';

/** A copy of a list line's known fields, or null when it is no list line. */
function pullOf(p) {
  if (!p || typeof p !== 'object') return null;
  const { number, title, author, updatedAt, url, state } = p;
  if (!isCount(number, 1) || !isText(title) || !(author === null || isText(author)) || !isText(updatedAt) || !isText(url)) return null;
  if (!state || typeof state !== 'object' || !isText(state.text) || !isText(state.dot)) return null;
  if (state.settling !== undefined && typeof state.settling !== 'boolean') return null;
  const line = { text: state.text, dot: state.dot };
  if (state.settling !== undefined) line.settling = state.settling;
  return { number, title, author, updatedAt, url, state: line };
}

/** A copy of a list's known fields, { pulls, total, at, choices }, or null when it does not check. */
function listOf(l) {
  if (!l || typeof l !== 'object') return null;
  const at = isText(l.at) ? Date.parse(l.at) : NaN;
  if (!Number.isFinite(at) || !isCount(l.total) || !Array.isArray(l.pulls) || l.pulls.length > MAX_PULLS) return null;
  if (!Array.isArray(l.choices) || l.choices.length > MAX_CHOICES) return null;
  const pulls = l.pulls.map(pullOf);
  const choices = l.choices.map((c) => (c && typeof c === 'object' && isBranch(c.name) && isCount(c.count) ? { name: c.name, count: c.count } : null));
  if (pulls.includes(null) || choices.includes(null)) return null;
  return { pulls, total: l.total, at: new Date(at).toISOString(), choices };
}

function createPullLists({ dir, branchesKept = 5, filesKept = 200, fs = require('fs') } = {}) {
  // GitHub's account and repo names have no case; a branch name has
  const keyOf = (account, repo) => (isText(account) && isText(repo) && ACCOUNT.test(account) && REPO.test(repo)
    ? { account: account.toLowerCase(), repo: repo.toLowerCase() } : null);
  const fileOf = (key) => path.join(dir, `${crypto.createHash('sha256').update(`${key.account}\n${key.repo}`).digest('hex').slice(0, 32)}.json`);
  /** The account and repo's lists, [{ branch, list }], the latest first: none when there is no file or it does not check. */
  const read = (key) => {
    let data;
    try {
      data = JSON.parse(fs.readFileSync(fileOf(key), 'utf8'));
    } catch {
      return [];
    }
    if (!data || typeof data !== 'object' || data.version !== VERSION || data.account !== key.account || data.repo !== key.repo) return [];
    if (!Array.isArray(data.lists)) return [];
    const lists = data.lists.map((e) => (e && typeof e === 'object' && isBranch(e.branch) && listOf(e) ? { branch: e.branch, list: listOf(e) } : null));
    return lists.includes(null) ? [] : lists;
  };
  // the files of the repos written last are kept, the others removed, the oldest first
  const prune = (written) => {
    try {
      const files = fs.readdirSync(dir).filter((n) => FILE.test(n)).map((n) => path.join(dir, n));
      if (files.length <= filesKept) return;
      const dated = [];
      for (const f of files) {
        if (f === written) continue;
        try { dated.push({ f, t: fs.statSync(f).mtimeMs }); } catch { /* gone already */ }
      }
      dated.sort((a, b) => a.t - b.t);
      for (const { f } of dated.slice(0, files.length - filesKept)) {
        try { fs.rmSync(f, { force: true }); } catch { /* left for the next write */ }
      }
    } catch { /* left for the next write */ }
  };
  return {
    /** The list kept for the account, repo and branch, { pulls, total, at, choices }, or undefined. */
    get(account, repo, branch) {
      try {
        const key = keyOf(account, repo);
        const entry = key && isBranch(branch) ? read(key).find((e) => e.branch === branch) : null;
        return entry ? entry.list : undefined;
      } catch {
        return undefined;
      }
    },
    /** The branch whose list was kept last for the account and repo, or null. */
    last(account, repo) {
      try {
        const key = keyOf(account, repo);
        const lists = key ? read(key) : [];
        return lists.length ? lists[0].branch : null;
      } catch {
        return null;
      }
    },
    /** Keeps the list as the branch's, the latest; false when it does not check or nothing was written. */
    set(account, repo, branch, list) {
      const key = keyOf(account, repo);
      const kept = key && isBranch(branch) ? listOf(list) : null;
      if (!kept) return false;
      const file = fileOf(key);
      const tmp = `${file}.${process.pid}.tmp`;
      try {
        const others = read(key).filter((e) => e.branch !== branch).map((e) => ({ branch: e.branch, ...e.list }));
        const lists = [{ branch, ...kept }, ...others].slice(0, branchesKept);
        // the folder and its files are the user's alone; written whole and renamed, so a reader never sees half a file
        fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
        fs.rmSync(tmp, { force: true });   // a stale one from a crashed process keeps its old mode otherwise
        fs.writeFileSync(tmp, JSON.stringify({ version: VERSION, account: key.account, repo: key.repo, lists }), { mode: 0o600 });
        fs.renameSync(tmp, file);
      } catch {
        try { fs.unlinkSync(tmp); } catch { /* nothing to remove */ }
        return false;
      }
      prune(file);
      return true;
    },
  };
}

module.exports = { createPullLists };
