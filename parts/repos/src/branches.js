'use strict';
// A checkout's branches, for the drop-down a repo row's branch label opens: its local branches (the current one first,
// then the one committed to last first), the remote-tracking branches its origin had at the last fetch that match what
// is typed, and whether what is typed could be a new branch. Switching, creating and fetching run git in the checkout
// with an argument list, never a shell. A name the page sends is taken only when this side lists it again (or, for a
// new branch, when git says it is a valid name), so the page can never make git take an option or another ref.
const { UNSEEN } = require('./signIn.js');

const REMOTE_ROWS = 20;     // the remote-tracking branches shown at most, of those whose name holds what is typed
const ERROR_LINES = 3;      // the lines of git's stderr shown when a switch or fetch fails
const HEADS = 'refs/heads/', ORIGIN = 'refs/remotes/origin/';
// for a git that is given a token: the programs of the copy's own that git runs by itself would see it, its hooks, the one
// that says which files changed, and those that run when git tidies up after a fetch, which can go on for long after it
const NO_HOOKS = ['-c', 'core.hooksPath=/dev/null', '-c', 'core.fsmonitor=false', '-c', 'maintenance.auto=false'];
// the lines of a failed fetch that don't say why: where it fetched from, each branch that came, and one that didn't when
// the line before gives the reason
const NO_REASON = /^(From | [ *+\-t=] )|\(unable to update local ref\)$/;

const git = async (run, dir, args, opts) => {
  try { return await run('git', ['-C', dir, ...args], opts); } catch (e) { return { code: -1, stdout: '', stderr: (e && e.message) || String(e) }; }
};

/** The first lines of what git said, for the drop-down, but for those that match `skip`; something when it said nothing.
 *  git writes its progress over itself in one line: what it wrote there last is that line. */
function gitError(res, fallback = 'git failed', skip = /^$/) {
  const lines = String((res && res.stderr) || '').split(/\r?\n/).map((l) => l.slice(l.lastIndexOf('\r') + 1)).filter((l) => !skip.test(l)).map((l) => l.trim()).filter(Boolean);
  return lines.length ? lines.slice(0, ERROR_LINES).join('\n') : `${fallback}${res && res.code != null ? ` (exit ${res.code})` : ''}`;
}

/** The ref names under `prefix`, the one committed to last first, without the prefix. */
async function refsUnder(run, dir, prefix) {
  const res = await git(run, dir, ['for-each-ref', '--sort=-committerdate', '--format=%(refname)', prefix]);
  if (res.code !== 0) throw new Error(gitError(res, 'git could not list the branches'));
  return res.stdout.split('\n').filter((l) => l.startsWith(prefix)).map((l) => l.slice(prefix.length));
}

/** Whether git takes `name` as a new branch's name; one starting with '-' is never asked about. */
async function validName(run, dir, name) {
  if (typeof name !== 'string' || !name || name.startsWith('-') || /\s/.test(name)) return false;
  const res = await git(run, dir, ['check-ref-format', '--branch', name]);
  // git expands @{-1} and the like to another branch's name: only a name that is itself is taken
  return res.code === 0 && res.stdout.trim() === name;
}

/** Every branch the checkout has: { current, local, remote }; `remote` leaves out origin/HEAD and those with a local
 *  branch of the same name. */
async function allBranches(run, dir) {
  const [local, remote, head] = await Promise.all([
    refsUnder(run, dir, HEADS), refsUnder(run, dir, ORIGIN), git(run, dir, ['symbolic-ref', '-q', 'HEAD']),
  ]);
  const ref = head.code === 0 ? head.stdout.trim() : '';
  const current = ref.startsWith(HEADS) ? ref.slice(HEADS.length) : null;
  const mine = new Set(local);
  return { current, local, remote: remote.filter((n) => n !== 'HEAD' && !mine.has(n)) };
}

/**
 * What the drop-down shows for `query`: the local branches whose name holds it (any case), the current one first and
 * marked; with a query, the first REMOTE_ROWS remote-tracking branches that hold it and how many more; and `create`, the
 * query when it names no branch here and is a valid name.
 */
async function listBranches(run, dir, query = '') {
  const q = String(query || '');
  const all = await allBranches(run, dir);
  const has = (n) => n.toLowerCase().includes(q.toLowerCase());
  const ordered = all.current && all.local.includes(all.current) ? [all.current, ...all.local.filter((n) => n !== all.current)] : all.local;
  const local = ordered.filter(has).map((name) => ({ name, current: name === all.current }));
  const hits = q ? all.remote.filter(has) : [];
  const exact = all.local.includes(q) || all.remote.includes(q);
  const create = q && !exact && await validName(run, dir, q) ? q : null;
  return { query: q, current: all.current, local, remote: hits.slice(0, REMOTE_ROWS), more: Math.max(0, hits.length - REMOTE_ROWS), create };
}

/**
 * Switches the checkout to `name`: `kind` 'local' (a branch it has), 'remote' (a remote-tracking branch with no local
 * one: git makes the local branch tracking it) or 'create' (a new branch from where HEAD is). The name must be one
 * listed again here for its kind; otherwise nothing runs. Returns { ok } or { ok: false, error }; a failed git changes
 * nothing it did not already refuse.
 */
async function switchBranch(run, dir, kind, name) {
  if (typeof name !== 'string' || !name || name.startsWith('-')) return { ok: false, error: 'Not a branch name.' };
  let all;
  try { all = await allBranches(run, dir); } catch (e) { return { ok: false, error: e.message }; }
  let res;
  if (kind === 'local') {
    if (!all.local.includes(name)) return { ok: false, error: `No local branch ${name}.` };
    if (name === all.current) return { ok: true };
    res = await git(run, dir, ['switch', '--', name]);
  } else if (kind === 'remote') {
    if (!all.remote.includes(name)) return { ok: false, error: `No branch ${name} on origin: fetch, then search again.` };
    res = await git(run, dir, ['switch', '--', name]);
    // git guesses the remote only when one remote has the name (and checkout.guess is on): else it is said in full
    if (res.code !== 0 && /matched multiple|ambiguous|invalid reference/i.test(res.stderr || '')) {
      res = await git(run, dir, ['switch', '-c', name, '--track', `origin/${name}`]);
    }
  } else if (kind === 'create') {
    if (all.local.includes(name) || all.remote.includes(name)) return { ok: false, error: `${name} exists already.` };
    if (!await validName(run, dir, name)) return { ok: false, error: `${name} is not a valid branch name.` };
    res = await git(run, dir, ['switch', '-c', name]);
  } else return { ok: false, error: 'Not a branch name.' };
  return res.code === 0 ? { ok: true } : { ok: false, error: gitError(res, 'git switch failed') };
}

/**
 * `git fetch origin`, which never asks for a password (UNSEEN); `branch`, one of origin's, comes too when the copy's settings
 * leave it out. `as` (signIn.js) signs it in as an account: then none of the copy's hooks run, which would see the token,
 * and submodules stay as they are, being other repos the sign-in is not for; without it git goes by its own settings.
 * `signal` stops it. Returns { ok } or { ok: false, error }.
 */
async function fetchOrigin(run, dir, { as = null, branch = '', signal } = {}) {
  const args = [...(as ? NO_HOOKS : []), ...(branch ? ['-c', `remote.origin.fetch=+${HEADS}${branch}:${ORIGIN}${branch}`] : []),
    'fetch', ...(as ? ['--no-recurse-submodules'] : []), 'origin'];
  const res = await git(run, dir, args, { env: as ? as.env : { ...process.env, ...UNSEEN }, signal });
  if (res.code === 0) return { ok: true };
  const error = gitError(res, 'git fetch failed', NO_REASON);
  return { ok: false, error: as ? as.mask(error) : error };
}

module.exports = { listBranches, switchBranch, fetchOrigin, validName, git, gitError, HEADS, ORIGIN, NO_HOOKS, REMOTE_ROWS, ERROR_LINES };
