'use strict';
// gh accounts and tokens (design 530, "Accounts"): the logins the gh CLI holds for github.com, and each one's token.
const { execFile } = require('node:child_process');

const HOST = 'github.com';
// One gh failed to log in to, had no answer about in time, or couldn't renew is a known account too: gh checks tokens online,
// so offline every login may fail here. GitHub's answer (a 401, or a network error) decides between an expired login and
// being offline.
const KNOWN = /(?:Logged in to|Failed to log in to|Timeout trying to log in to|Refresh token for) github\.com account (\S+)/;
const COLORS = /\x1b\[[0-9;]*m/g;   // forced on by CLICOLOR_FORCE in the person's environment

class NoGhError extends Error {
  constructor() { super('Sign in with `gh auth login`'); this.name = 'NoGhError'; }
}

/** Logins from `gh auth status` text, in order, unique, including failed ("Failed to log in") ones. */
function parseAuthStatus(text) {
  const out = [];
  for (const line of String(text || '').replace(COLORS, '').split(/\r?\n/)) {
    const m = KNOWN.exec(line);
    if (m && !out.includes(m[1])) out.push(m[1]);
  }
  return out;
}

/** Runs gh. Resolves, never rejects; a missing gh is code 127. */
function defaultRun(args) {
  return new Promise((resolve) => {
    execFile('gh', args, { maxBuffer: 1024 * 1024 }, (err, stdout, stderr) => {
      if (!err) return resolve({ code: 0, stdout, stderr });
      if (err.code === 'ENOENT') return resolve({ code: 127, stdout: '', stderr: String(err.message) });
      resolve({ code: typeof err.code === 'number' ? err.code : 1, stdout: stdout || '', stderr: stderr || String(err.message) });
    });
  });
}

function createAccounts({ run, allowed }) {
  const tokens = new Map();
  const only = () => (allowed && allowed()) || [];
  return {
    async list() {
      const r = await run(['auth', 'status', '--hostname', HOST]);
      if (r.code === 127) throw new NoGhError();
      let logins = parseAuthStatus(`${r.stdout}\n${r.stderr}`);
      if (only().length) logins = logins.filter((l) => only().includes(l));
      for (const l of [...tokens.keys()]) if (!logins.includes(l)) tokens.delete(l);   // signed out of gh, or left out: not kept here
      if (!logins.length) throw new NoGhError();
      return logins;
    },
    async token(login, opts) {
      if (!(opts && opts.fresh) && tokens.has(login)) return tokens.get(login);
      const r = await run(['auth', 'token', '--hostname', HOST, '--user', login]);
      const t = String(r.stdout || '').trim();
      if (r.code !== 0 || !t) throw new Error(`${login}: gh login expired, run \`gh auth login\``);
      tokens.set(login, t);
      return t;
    },
  };
}

module.exports = { parseAuthStatus, createAccounts, NoGhError, defaultRun };
