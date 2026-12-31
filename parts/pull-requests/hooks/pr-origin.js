#!/usr/bin/env node
'use strict';
// A Claude Code PostToolUse hook (design 530, "Where a PR was made"). After a Bash call that ran `gh pr create`,
// it adds a hidden record to the new PR's description: the machine, the Claude Code session, its folder and its
// transcript; in a public repository, the session alone. kestrel reads it back from GitHub, so every window on every
// machine can say where the PR was made.
//
// Install in ~/.claude/settings.json (KESTREL_MACHINE names the machine; the hostname otherwise):
//   "hooks": { "PostToolUse": [ { "matcher": "Bash", "hooks": [
//     { "type": "command", "command": "KESTREL_MACHINE=desktop node /path/to/kestrel/hooks/pr-origin.js" } ] } ] }
//
// It never blocks or fails Claude: it answers at once, asks GitHub in a detached process, and logs how that went to
// ~/.cache/agentic-works/pr-origin.log. No dependencies: this file is copied by itself. It needs `gh`, signed in to the
// account that opened the PR, which needn't be the one gh is on.
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawn, spawnSync } = require('child_process');

const PR_URL = /https:\/\/github\.com\/[A-Za-z0-9-]+\/[A-Za-z0-9._-]+\/pull\/[1-9][0-9]*/g;
const MARK = /<!--\s*pr-origin:\s*[A-Za-z0-9+/=]+\s*-->/;
const LOG = path.join(os.homedir(), '.cache', 'agentic-works', 'pr-origin.log');
const HOST = ['--hostname', 'github.com'];
const HOUR = 60 * 60 * 1000;
// an account in what `gh auth status` says, as src/accounts.js reads it
const ACCOUNT = /(?:Logged in to|Failed to log in to) github\.com account (\S+)/g;

// The log's folder is the parts' shared one, with their copies in it: made 0700 and the log 0600, as theirs are
function log(line) {
  try { fs.mkdirSync(path.dirname(LOG), { recursive: true, mode: 0o700 }); fs.appendFileSync(LOG, `${new Date().toISOString()} ${line}\n`, { mode: 0o600 }); } catch (_) { /* never fail the hook */ }
}

/** The PR URL a `gh pr create` printed, or null when this call wasn't one. */
function createdPrUrl(input) {
  if (!input || input.tool_name !== 'Bash') return null;
  const command = (input.tool_input && input.tool_input.command) || '';
  if (!/\bgh\s+pr\s+create\b/.test(command)) return null;
  const r = input.tool_response || {};
  const out = typeof r === 'string' ? r : `${r.stdout || ''}\n${r.stderr || ''}`;
  const urls = out.match(PR_URL);
  return urls ? urls[urls.length - 1] : null;
}

/** Where the PR was made. */
function originOf(input, env = process.env, now = new Date()) {
  return {
    host: env.KESTREL_MACHINE || os.hostname(),
    session: input.session_id || null,
    cwd: input.cwd || null,
    transcript: input.transcript_path || null,
    at: now.toISOString(),
  };
}

/** The hidden record for the PR description. */
const originMarker = (origin) => `<!-- pr-origin: ${Buffer.from(JSON.stringify(origin)).toString('base64')} -->`;

/** The description with the record added, or null when it already has one. */
function withMarker(body, marker) {
  if (MARK.test(body || '')) return null;
  return `${(body || '').replace(/\s+$/, '')}\n\n${marker}\n`;
}

/** What gh printed, asked as it is, or as the account of `token`. Throws what it said when it failed. */
function gh(args, { token, input } = {}) {
  const r = spawnSync('gh', args, { input, encoding: 'utf8', timeout: 30000, maxBuffer: 8 * 1024 * 1024,
    env: token ? { ...process.env, GH_TOKEN: token } : process.env });
  if (r.error) throw r.error;
  if (r.status !== 0) throw new Error(r.stderr.trim().replace(/\s*\n\s*/g, ' '));   // the log has a line for each PR
  return r.stdout;
}

/** The other accounts signed in to gh, as { login, token }. A token goes to gh alone: none is ever logged. */
function others() {
  const tokenOf = (...user) => { try { return gh(['auth', 'token', ...HOST, ...user]).trim(); } catch (_) { return ''; } };
  // its answer counts though it fails, as it does when one of the logins has run out
  const { stdout, stderr } = spawnSync('gh', ['auth', 'status', ...HOST], { encoding: 'utf8', timeout: 30000 });
  const logins = new Set([...`${stdout}\n${stderr}`.matchAll(ACCOUNT)].map((m) => m[1]));
  const own = tokenOf();
  return [...logins].map((login) => ({ login, token: tokenOf('--user', login) })).filter(({ token }) => token && token !== own);
}

/** Adds the record to the PR, as one account, and says how it went, for the log. Only the account that opened the PR
 *  writes to it, since GitHub shows who edited it. Through GitHub's API, not `gh pr edit`: Ubuntu's gh (2.45) asks there
 *  for the PR's classic projects, which GitHub now refuses, so it fails on every PR. */
function record(url, origin, { login, token } = {}) {
  const [owner, repo, , number] = url.split('/').slice(3);
  const pull = `repos/${owner}/${repo}/pulls/${number}`;
  const read = (what) => JSON.parse(gh(['api', ...HOST, what], { token }));
  const me = read('user');   // first, so that the PR's text is read just before it is written, with the least time for others' edits
  const pr = read(pull);
  // the command's words and an address it printed are all the hook has to go by, and a call that looks for `gh pr create`
  // in old chats and lists their PRs has both; one that did open a PR may go on for some minutes after
  if (Date.parse(origin.at) - Date.parse(pr.created_at) > HOUR) return `opened ${pr.created_at}, so not in this call`;
  if (pr.user.login !== me.login) throw new Error(`${pr.user.login} opened it`);
  // anybody can read a public repository: there it is the chat's id, by which the chat is found, and the time, but not
  // the machine's name, the folder and the transcript's path
  const { session, at } = origin;
  const body = withMarker(pr.body, originMarker(pr.base.repo.private === true ? origin : { session, at }));
  if (body === null) return 'already has a pr-origin record';
  gh(['api', ...HOST, '--method', 'PATCH', pull, '--input', '-'], { token, input: JSON.stringify({ body }) });
  return login ? `recorded as ${login}` : 'recorded';
}

/** The record as the account gh is on, and when that one can't, as each other one till one can. */
function apply(url, origin) {
  const failed = [];
  const tried = (account) => {
    try { log(`${url}: ${record(url, origin, account)}`); return true; } catch (e) {
      failed.push(`As ${account ? account.login : 'gh is'}: ${e.message}`);
      return false;
    }
  };
  if (!tried() && !others().some(tried)) log(`${url}: not recorded. ${failed.join('. ')}`);
}

function main() {
  if (process.argv[2] === '--apply') { apply(process.argv[3], JSON.parse(process.argv[4])); return; }
  let raw = '';
  process.stdin.setEncoding('utf8');
  process.stdin.on('data', (c) => { raw += c; });
  process.stdin.on('end', () => {
    try {
      const input = JSON.parse(raw);
      const url = createdPrUrl(input);
      if (!url) return;
      const child = spawn(process.execPath, [__filename, '--apply', url, JSON.stringify(originOf(input))], { detached: true, stdio: 'ignore' });
      child.unref();
    } catch (e) { log(`hook input: ${e.message}`); }
  });
}

if (require.main === module) main();
module.exports = { createdPrUrl, originOf, originMarker, withMarker, MARK, LOG };
