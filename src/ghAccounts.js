'use strict';
// The accounts gh is signed in to on github.com (note 110, "GitHub accounts"): read from `gh auth status`, and the two
// changes the Connections page makes to one of them, gh's default (`gh auth switch`) and out of gh on this computer
// (`gh auth logout`). gh holds several since 2.40, and acts as one of them, its default: every gh command does that
// names no account, and git does where gh is its helper. gh keeps the tokens; none is read, logged or shown here.

const HOST = 'github.com';
const STATUS_ARGS = ['auth', 'status', '--hostname', HOST];
const USED_ARGS = ['config', 'get', 'user', '--host', HOST];   // from gh's own file: at once, and offline too
const LIMIT_MS = 10000;   // for its status gh asks GitHub about each account's token
const CHANGE_LIMIT_MS = 30000;   // gh from 2.106 on gives GitHub 15 s to revoke the token of an account it signs out
const OUTPUT_MAX = 64 * 1024;
const LATE = "gh didn't answer in time";
const NO_GH = "gh isn't installed. Install it from https://cli.github.com, or let the Agentic Works installer install it.";
const COLORS = /\x1b\[[0-9;]*m/g;   // forced on by CLICOLOR_FORCE in the person's environment
// An account whose token GitHub refused, or wouldn't renew, or that couldn't be asked about in time, is one gh has all the
// same. Before 2.40 gh said "as", and held one account a host: another sign-in took its place
const ACCOUNT = /(Logged in to|Failed to log in to|Timeout trying to log in to|Refresh token for) github\.com (account|as) ([A-Za-z0-9][\w-]*)(?!\S)/;
const ACTIVE = /^\s*- Active account: (true|false)\s*$/;
const LOGIN = /^[A-Za-z0-9][\w-]*$/;

/**
 * gh with argv (no shell), no terminal and no input. Never rejects: { code, output, error, late }, `late` when it was
 * stopped after `limitMs`, if given. `onText(output)`: each time it prints, with all of it so far; `onChild(child)`: to
 * stop it.
 */
function runGh(spawn, args, { env = process.env, limitMs, onText = () => {}, onChild = () => {} }) {
  return new Promise((resolve) => {
    let child, timer, output = '', error = null;
    const end = (code, late = false) => { clearTimeout(timer); resolve({ code, output, error, late }); };
    try {
      // GH_PROMPT_DISABLED: gh never waits on a question; GH_BROWSER: gh opens nothing itself (the page's button does)
      child = spawn('gh', args, { stdio: ['ignore', 'pipe', 'pipe'], env: { ...env, GH_PROMPT_DISABLED: '1', GH_BROWSER: 'true' } });
    } catch (err) {
      error = err;
      end(null);
      return;
    }
    onChild(child);
    const read = (b) => {
      if (output.length < OUTPUT_MAX) output += String(b);
      onText(output);
    };
    if (child.stdout) child.stdout.on('data', read);
    if (child.stderr) child.stderr.on('data', read);
    child.on('error', (err) => { error = err; });
    child.on('close', (code) => end(code));
    if (!limitMs) return;
    timer = setTimeout(() => { child.kill(); end(null, true); }, limitMs);
    timer.unref();
  });
}

/** `gh auth status`'s text → { accounts: [{ login, signedIn, active }], single }: `active` on the one gh uses, `single` for
 *  a gh that holds one account only. */
function parseStatus(text) {
  const accounts = [];
  let single = false, last = null;
  for (const line of text.replace(COLORS, '').split(/\r?\n/)) {
    const a = ACCOUNT.exec(line), active = ACTIVE.exec(line);
    if (a) {
      const old = a[2] === 'as';
      if (old) single = true;
      // one listed twice (a token in the environment, and the same account stored) is as gh has it first
      last = accounts.some((x) => x.login === a[3]) ? null : { login: a[3], signedIn: a[1] === 'Logged in to', active: old };
      if (last) accounts.push(last);
    } else if (active && last) last.active = active[1] === 'true';
  }
  return { accounts, single };
}

/** gh's accounts, as parseStatus gives them; none without gh. { accounts: null, why } when they aren't known, which isn't
 *  the same as none: gh was too slow, was stopped, or couldn't be started. */
async function readAccounts(spawn, opts) {
  const r = await runGh(spawn, STATUS_ARGS, { limitMs: LIMIT_MS, ...opts });
  const why = r.late ? LATE : r.error ? (r.error.code === 'ENOENT' ? '' : r.error.message) : r.code === null ? 'gh was stopped' : '';
  return why ? { accounts: null, why } : parseStatus(r.output);
}

/** The login of the account gh uses; '' with none, or when gh doesn't say. */
async function usedAccount(spawn, opts) {
  const r = await runGh(spawn, USED_ARGS, { limitMs: LIMIT_MS, ...opts });
  const login = r.code === 0 ? r.output.trim() : '';
  return LOGIN.test(login) ? login : '';
}

/** The logins gh is signed in to, of `accounts`; none while they aren't known. */
const signedInTo = (accounts) => (accounts || []).filter((a) => a.signedIn).map((a) => a.login);

/** One of gh's accounts made its default ('default'), or signed out of gh on this computer ('remove'): '', or why not. */
async function changeAccount(spawn, what, login, opts) {
  const verb = what === 'default' ? 'switch' : what === 'remove' ? 'logout' : '';
  if (!verb || typeof login !== 'string' || !LOGIN.test(login)) return 'that is no account of gh';
  // the list it was picked from may be older than a `gh auth switch` in a terminal; and with its default gone, gh would
  // take another of its accounts by itself
  if (what === 'remove' && (await usedAccount(spawn, opts)) === login) return "it is gh's default now";
  const change = (...more) => runGh(spawn, ['auth', verb, '--hostname', HOST, '--user', login, ...more], { limitMs: CHANGE_LIMIT_MS, ...opts });
  let r = await change();
  // from 2.106 on gh keeps an account whose token it can't have GitHub revoke, as offline, or where GitHub doesn't know the
  // token any more, and says how to sign it out here alone
  if (r.code !== 0 && r.output.includes('--no-revoke')) r = await change('--no-revoke');
  if (r.code === 0) return '';
  if (r.late) return LATE;
  if (r.error && r.error.code === 'ENOENT') return NO_GH;
  return r.output.replace(COLORS, '').replace(/\s+/g, ' ').trim().slice(0, 300) || (r.error && r.error.message) || `gh exited with ${r.code}`;
}

module.exports = { runGh, parseStatus, readAccounts, signedInTo, usedAccount, changeAccount, STATUS_ARGS, USED_ARGS, NO_GH };
