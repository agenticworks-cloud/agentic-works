'use strict';
// Temporary git repos for the tests, built with real git: main with a first commit, then files written, removed or
// renamed and committed, branches, and merges whose conflicts are resolved by given contents. Commits are made by Acme
// Works <dev@example.com> unless an author is given, each a minute after the one before, so git's order is the test's.
// The test file sets GIT_CONFIG_GLOBAL=/dev/null and GIT_CONFIG_NOSYSTEM=1 at its top, before any git runs, so neither
// this helper nor the code under test reads the user's git settings. The repos are removed when the process exits.
const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFileSync } = require('child_process');

const IDENTITY = { GIT_AUTHOR_NAME: 'Acme Works', GIT_AUTHOR_EMAIL: 'dev@example.com',
  GIT_COMMITTER_NAME: 'Acme Works', GIT_COMMITTER_EMAIL: 'dev@example.com' };
const repos = [];
process.once('exit', () => { for (const dir of repos) fs.rmSync(dir, { recursive: true, force: true }); });
let minutes = 0;

/**
 * A repo on main whose first commit holds `files` ({ path: text or Buffer }). Writing, removing, renaming, branching
 * and switching return the repo, so they chain; `commit` and `merge` return the new commit's SHA.
 */
function makeRepo(files = {}) {
  if (process.env.GIT_CONFIG_GLOBAL !== '/dev/null' || process.env.GIT_CONFIG_NOSYSTEM !== '1') {
    throw new Error('Set GIT_CONFIG_GLOBAL=/dev/null and GIT_CONFIG_NOSYSTEM=1 at the top of the test file.');
  }
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'security-review-'));
  repos.push(dir);
  const run = (args, env = {}) => execFileSync('git', args,
    { cwd: dir, env: { ...process.env, ...IDENTITY, ...env }, stdio: ['ignore', 'pipe', 'pipe'] }).toString().trim();
  // A path in the repo is text, or a Buffer for a name whose bytes aren't UTF-8.
  const at = (file) => (Buffer.isBuffer(file) ? Buffer.concat([Buffer.from(`${dir}/`), file]) : path.join(dir, file));
  const folder = (full) => (Buffer.isBuffer(full) ? full.subarray(0, full.lastIndexOf('/')) : path.dirname(full));
  const repo = {
    dir,
    /** Runs git in the repo; its output, trimmed. */
    git: (...args) => run(args),
    write(file, content) {
      fs.mkdirSync(folder(at(file)), { recursive: true });
      fs.writeFileSync(at(file), content);
      return repo;
    },
    remove(file) {
      fs.rmSync(at(file));
      return repo;
    },
    rename(from, to) {
      fs.mkdirSync(folder(at(to)), { recursive: true });
      fs.renameSync(at(from), at(to));
      return repo;
    },
    /** Commits every change in the tree, as `author` ('Name <email>') when one is given. */
    commit(message, { author } = {}) {
      run(['add', '-A']);
      const date = `${1700000000 + ++minutes * 60} +0000`;
      run(['commit', '-q', '--allow-empty', '-m', message, ...(author ? [`--author=${author}`] : [])],
        { GIT_AUTHOR_DATE: date, GIT_COMMITTER_DATE: date });
      return repo.sha();
    },
    /** Makes a branch here and switches to it. */
    branch(name) {
      run(['switch', '-q', '-c', name]);
      return repo;
    },
    switch(name) {
      run(['switch', '-q', name]);
      return repo;
    },
    /**
     * Merges `branch` into the current one, `files` written over the result first: a conflict's resolution, a content
     * of null removing the file. `files` is { path: content }, or [path, content] pairs when a path is a Buffer.
     */
    merge(branch, files = {}, message = `Merge ${branch}`) {
      try { run(['merge', '-q', '--no-ff', '--no-commit', branch]); } catch (err) {
        if (!fs.existsSync(at('.git/MERGE_HEAD'))) throw err;   // a conflict leaves the merge open; else it failed
      }
      for (const [file, content] of Array.isArray(files) ? files : Object.entries(files)) {
        if (content === null) repo.remove(file); else repo.write(file, content);
      }
      return repo.commit(message);
    },
    /** The full SHA of `rev`. */
    sha: (rev = 'HEAD') => run(['rev-parse', rev]),
  };
  run(['init', '-q', '-b', 'main']);
  for (const [file, content] of Object.entries(files)) repo.write(file, content);
  repo.commit('First commit');
  return repo;
}

module.exports = { makeRepo };
