'use strict';
// Runs git for Publish, which copies each reviewed merge of the private main to the public repo. Same call shape as the
// review's runner (.github/security-review/collect.js), plus env and input; a failure keeps git's own words on the
// error's .stderr, off its message, so a push's refusal can be read without the log holding a path or a token.
// Why: docs/notes/910-repo.going-public.md.
const { execFileSync } = require('child_process');

/** A failed git call: the message says only the subcommand and exit code; git's stderr is kept as text on .stderr. */
class GitError extends Error {
  constructor(subcommand, code, stderr) {
    super(`git ${subcommand} failed (exit ${code})`);
    this.name = 'GitError';
    this.code = code;
    this.stderr = stderr;
  }
}

/**
 * Runs git in `cwd`, core.quotePath off, GIT_TERMINAL_PROMPT=0 and `env` over process.env: `git(args)` gives its output
 * as text, `git(args, { buffer: true })` bytes; `input` is written to git's stdin.
 */
function makeGit(cwd) {
  return (args, { env = {}, input, buffer = false } = {}) => {
    let out;
    try {
      out = execFileSync('git', ['-c', 'core.quotePath=false', ...args], {
        cwd, maxBuffer: 1 << 30, stdio: ['pipe', 'pipe', 'pipe'],
        env: { ...process.env, GIT_TERMINAL_PROMPT: '0', ...env },
        ...(input === undefined ? {} : { input }),
      });
    } catch (err) {
      throw new GitError(args[0], err.status, err.stderr ? err.stderr.toString() : '');
    }
    return buffer ? out : out.toString();
  };
}

/** The environment that gives one git call the token as an HTTP header; the token is never in a URL or an argument. */
function authEnv(token) {
  const basic = Buffer.from(`x-access-token:${token}`).toString('base64');
  return { GIT_CONFIG_COUNT: '1', GIT_CONFIG_KEY_0: 'http.extraHeader',
    GIT_CONFIG_VALUE_0: `AUTHORIZATION: basic ${basic}` };
}

module.exports = { makeGit, authEnv, GitError };
