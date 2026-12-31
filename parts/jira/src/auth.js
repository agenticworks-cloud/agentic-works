'use strict';
// Credentials: an Atlassian API token, or a token file another tool keeps (design 410, "Signing in").
// jay never writes the token file; a refresh is the user's command, serialised across windows by lockDir/refresh.lock
// (~/.local/share/agentic-works/jira), and by the old version's lock too while that folder is there (oldLockDir).
// A file that Agentic Works keeps (note 140) is renewed by its keeper, which jay asks instead of running the command.
const fs = require('node:fs'); const path = require('node:path');
const { spawn } = require('node:child_process');
const { takeLocks, releaseLocks } = require('./refreshLock');

const REFRESH_MARGIN_S = 240; // below jira-mcp's 300, so a token we just refreshed is never "expiring" to jay
const REFRESH_TIMEOUT_MS = 60000;
const STDERR_KEEP = 2000;
const STDERR_GRACE_MS = 100;
// How often a file that another VS Code keeps is read again, as that one may be renewing it just then
const WAITS = 20;
const WAIT_MS = 1000;
const APP_MAX = 60; // of the name of who keeps a file, in a message
// The keeper's answers (src/keeper.js, renew) that sign him out once there is no token to use, and the reason of each
const SIGNED_OUT = { refused: 'refreshFailed', closed: 'keyringClosed', unread: 'storageUnread', elsewhere: 'keptElsewhere' };

class SignInNeeded extends Error {
  constructor(reason) { super(`sign-in needed: ${reason}`); this.name = 'SignInNeeded'; this.reason = reason; }
}
// An Offline as http.js has it. That file requires this one, so its class can't be used here; callers go by the name
const offline = () => Object.assign(new Error("The sign-in can't be renewed just now; try again"), { name: 'Offline' });

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/** The folder the part's older version kept its files and refresh lock in: the lock is taken there while it exists, never made. */
const oldLockDir = (home) => path.join(home, '.jay');

const stripSlash =(s) => String(s || '').replace(/\/+$/, '');

function createApiTokenAuth({ site, email, token }) {
  const base = stripSlash(site);
  return {
    kind: 'apiToken',
    baseUrl: () => base,
    siteUrl: () => base,
    wikiBaseUrl: () => base + '/wiki',
    confluenceAccess: () => 'full',
    confluenceFiles: () => true,
    header: async () => 'Basic ' + Buffer.from(`${email}:${token}`).toString('base64'),
    onUnauthorized: async () => false,
    describe: () => 'API token',
    email: () => email || null,
  };
}

function runCommand(cmd, { timeoutMs }) {
  return new Promise((resolve) => {
    let stderr = '', timedOut = false, done = false;
    const child = spawn(cmd, { shell: true, detached: true, stdio: ['ignore', 'ignore', 'pipe'] });
    const kill = () => { try { process.kill(-child.pid, 'SIGKILL'); } catch { try { child.kill('SIGKILL'); } catch { /* already gone */ } } };
    // Never wait on the stderr pipe: a background process the command left behind can hold it open for as long as it likes.
    const finish = (code) => {
      if (done) return; done = true; clearTimeout(timer); child.stderr.destroy();
      resolve({ code, timedOut, stderr: stderr.slice(-STDERR_KEEP) });
    };
    const timer = setTimeout(() => { timedOut = true; kill(); finish(null); }, timeoutMs);
    child.stderr.on('data', (d) => { stderr = (stderr + d).slice(-STDERR_KEEP); });
    child.on('error', () => finish(null));
    child.on('close', (code) => finish(code));
    child.on('exit', (code) => setTimeout(() => finish(code), STDERR_GRACE_MS)); // 'close' normally wins and has all of stderr
  });
}

function jwtExp(token) {
  try { const exp = JSON.parse(Buffer.from(String(token).split('.')[1], 'base64url').toString()).exp; return typeof exp === 'number' ? exp : null; } catch { return null; }
}

/**
 * Who keeps a sign-in's long-lived token, as its file says: { app, id }, or null when nobody does. A sign-in with both
 * its tokens is whole, whatever a tool has left in it beside them: the keeper goes by that too (src/keptFile.js).
 */
function keeperIn({ kept_by: by, access_token: token, refresh_token: longLived }) {
  return by && by.id && typeof by.id === 'string' && !(token && longLived) ? by : null;
}

/**
 * @param o.signIns () → the service that has a kept sign-in renewed (note 140): renew(file, { refused, byUser }) →
 *                  { how, app }. Undefined while there is none
 * @param o.keeperFault (fault, asked) → hears how each question to that service ended: a fault of its own, by its code
 *                  or name, and what it was asked; or null, once it answers
 * @param o.wait    (ms) → a promise: for tests
 */
function createTokenFileAuth({ file, refreshCommand, lockDir, oldLockDir = null, run = runCommand, now = Date.now, lockPollMs, lockStaleMs,
  signIns = () => undefined, keeperFault = () => {}, wait = sleep }) {
  let cache = null;        // { sig, creds, kept }: the file as last read, keyed by mtime and size; kept: keeperIn's
  let used = null;         // the access token last handed out, so onUnauthorized knows what was rejected
  let accepted = false;    // the command exited 0 but the token is still expiring: use it until a 401 (or it really expires)
  let inflight = null;
  let asking = null;       // { refused, how }: the question to the keeper that is under way, and its answer to come
  let waiting = null;      // the wait for another VS Code's token that is under way

  function read() {
    let st, creds;
    try { st = fs.statSync(file); } catch { throw new SignInNeeded('none'); }
    const sig = `${st.mtimeMs}:${st.size}`;
    if (cache && cache.sig === sig) return cache;
    try { creds = JSON.parse(fs.readFileSync(file, 'utf8')); } catch { throw new SignInNeeded('none'); }
    // a kept one with no token is no reason to stop here: its keeper may have written one by the time it has answered
    if (!creds || !(creds.access_token || keeperIn(creds))) throw new SignInNeeded('none');
    return (cache = { sig, creds, kept: keeperIn(creds) });
  }
  // A kept sign-in says itself when its token ends, or else the token does, as its keeper has it (1e11 and over is
  // milliseconds, which some tool may write). In any other file only the token counts.
  const endsAt = ({ creds, kept }) => (kept && Number.isFinite(creds.expires_at) && creds.expires_at < 1e11 ? creds.expires_at : jwtExp(creds.access_token));
  const secsLeft = (c) => { const e = endsAt(c); return e === null ? Infinity : e - now() / 1000; };
  const expiring = (c) => secsLeft(c) <= REFRESH_MARGIN_S;

  // Our lock, then the old one while its folder is there: an older version of the part, still running in another window,
  // takes that one. The old folder is never made.
  const places = [{ dir: lockDir, make: true }, ...(oldLockDir ? [{ dir: oldLockDir, make: false }] : [])];

  async function refresh(force) {
    const held = await takeLocks(places, { pollMs: lockPollMs, staleMs: lockStaleMs });
    try {
      let c = read(); // another window may have refreshed while we waited
      // or the keeper taken the file over: it needs this lock too, so it is asked once the lock is let go
      if (c.kept) return c;
      if (force ? c.creds.access_token !== used : !expiring(c)) return c;
      if (!refreshCommand) { if (secsLeft(c) <= 0) throw new SignInNeeded('expired'); return c; }
      const r = await run(refreshCommand, { timeoutMs: REFRESH_TIMEOUT_MS });
      if (r.code !== 0 || r.timedOut) throw new SignInNeeded('refreshFailed');
      c = read();
      if (expiring(c)) accepted = true;
      return c;
    } finally { releaseLocks(held); }
  }
  const single = (force) => (inflight || (inflight = refresh(force).finally(() => { inflight = null; })));

  /** For a file nobody keeps: has the command renew the token when that is due. Resolves to the file as it is then. */
  async function ownToken(c) {
    if (!expiring(c)) accepted = false;
    else if ((!accepted || secsLeft(c) <= 0) && (refreshCommand || secsLeft(c) <= 0)) return single(false);
    return c;
  }

  // ---- a file that Agentic Works keeps (note 140)
  const lasts = (c, secs = 0) => Boolean(c.creds.access_token) && secsLeft(c) > secs;
  const hasOther = (c, refused) => Boolean(c.creds.access_token) && c.creds.access_token !== refused;

  /** The keeper's answer, once it has renewed what was due. `what`: { refused }, the token that got a 401 before its
   *  time; { byUser: true }, asked by the user; or {}, as a token is needed. */
  async function question(what) {
    try {
      const keeper = signIns(), how = keeper ? (await keeper.renew(file, what)).how : 'elsewhere';
      keeperFault(null);
      return how;
    } catch (e) {
      // never its message, which may quote what is in the file
      keeperFault((e && (e.code || e.name)) || 'no code', what.byUser ? 'by the user' : 'refused' in what ? 'about a refused token' : 'for a token');
      return 'offline';
    }
  }
  // One question at a time, and whoever needs a token meanwhile shares it. A refused token has a question of its own:
  // the answer to any other says nothing about it.
  async function ask(what) {
    const { refused } = what;
    while (asking && refused !== undefined && asking.refused !== refused) await asking.how;
    if (!asking) asking = { refused, how: question(what).finally(() => { asking = null; }) };
    return asking.how;
  }

  /**
   * Another VS Code keeps the file, so it can't be renewed here: waits for a token with time left to come into it.
   * Resolves to the file with that token, or to null when nobody keeps it any more and its token has ended.
   */
  async function comingToken() {
    for (let i = 0; i < WAITS; i++) {
      await wait(WAIT_MS);
      const c = read();
      if (lasts(c)) return c;
      if (!c.kept) return null;
    }
    throw new SignInNeeded('keptElsewhere');
  }

  /**
   * Asks the keeper for a token, or for another one than `refused`, and resolves to the file as it is then, or to null
   * when nobody keeps it any more, so it goes its own way. Throws when there is no token to use: SignInNeeded only for
   * what he can mend by signing in or by restarting VS Code, and Offline for the rest. Asked by the user (`byUser`), it
   * says so at once, with no wait for another VS Code; and that is a question of its own, as the answer to another may
   * only be that the keeper waits out a gap.
   */
  async function askKeeper(what = {}) {
    const { refused, byUser } = what, how = await (byUser ? question(what) : ask(what)), c = read();
    if (!c.kept) return null;
    if (refused === undefined ? lasts(c) : hasOther(c, refused)) return c;
    // No better token than the file's can be had, so if that one has ended, it is the clock that is wrong. After
    // 'none', the file was taken over again before we read it
    if (how === 'fresh' || how === 'none') return c;
    if (how === 'elsewhere' && !byUser) return lasts(c) ? c : (waiting || (waiting = comingToken().finally(() => { waiting = null; })));
    throw SIGNED_OUT[how] ? new SignInNeeded(SIGNED_OUT[how]) : offline();
  }

  /** Who keeps the file, by the name in it, on one line; '' when nobody does. Never throws. */
  function keptBy() {
    let by = null;
    try { by = read().kept; } catch { /* no sign-in in it: nobody keeps it */ }
    if (!by) return '';
    return (typeof by.app === 'string' && by.app.replace(/[\s\p{Cc}]+/gu, ' ').slice(0, APP_MAX).trim()) || 'Agentic Works';
  }

  const scopes = () => String(read().creds.scope || '').split(/\s+/);

  return {
    kind: 'tokenFile',
    baseUrl: () => `https://api.atlassian.com/ex/jira/${read().creds.cloud_id}`,
    siteUrl: () => stripSlash(read().creds.jira_url),
    wikiBaseUrl: () => `https://api.atlassian.com/ex/confluence/${read().creds.cloud_id}/wiki`,
    confluenceAccess() {
      const has = scopes();
      return has.includes('write:page:confluence') ? 'full' : has.includes('read:page:confluence') ? 'read' : 'none';
    },
    // whether the files attached to pages may be read: the pictures in a page are among them
    confluenceFiles: () => scopes().includes('read:attachment:confluence'),
    async header() {
      let c = read();
      if (!c.kept) c = await ownToken(c);
      // kept already, or by the time we had the lock
      if (c.kept && !lasts(c, REFRESH_MARGIN_S)) c = (await askKeeper()) || (await ownToken(read()));
      if (!c.creds.access_token) throw new SignInNeeded('refreshFailed');
      used = c.creds.access_token;
      return 'Bearer ' + used;
    },
    // May throw SignInNeeded (e.g. 'refreshFailed') instead of resolving false, and Offline for a kept file; callers
    // let either propagate. `sent`: the refused request's Authorization header
    async onUnauthorized(sent) {
      accepted = false;
      // What was refused: in a kept file the token that request was sent with, as another may have been handed out
      // since; in any other file the one handed out last, as ever
      const last = used, refused = /^Bearer /.test(sent) ? sent.slice(7) : last;
      const kept = Boolean(keptBy());   // never throws: a file that can't be read just now may be one being refreshed
      if (kept) {
        const c = await askKeeper({ refused });
        if (c) return hasOther(c, refused);
      }
      if (!refreshCommand) return read().creds.access_token !== (kept ? refused : last);
      if (!(await single(true)).kept) return true;
      const c = await askKeeper({ refused });   // taken over while we waited for the lock
      return !c || hasOther(c, refused);
    },
    /** For a Refresh, a Check all or a Sign In: has the keeper renew a file it keeps, whatever gap it waits out. Not
     *  while the token has more left than a request asks for, as the keeper may take 20 s to answer. Throws why there
     *  is no token to use, as no request has to find that out again. */
    async renewNow() { if (keptBy() && !lasts(read(), REFRESH_MARGIN_S)) await askKeeper({ byUser: true }); },
    describe: () => 'token file',
    keptBy,
  };
}

// NAME=value lines of a jira-mcp wrapper or env file: optional `export`, optional matching quotes. Never executed.
function parseEnv(text) {
  const out = {};
  for (const line of text.split(/\r?\n/)) {
    const m = /^\s*(?:export\s+)?([A-Za-z_][A-Za-z0-9_]*)=(.*)$/.exec(line);
    if (!m) continue;
    let v = m[2].trim();
    const q = /^(["'])(.*)\1$/.exec(v);
    if (q) v = q[2];
    out[m[1]] = v;
  }
  return out;
}

// Basic auth from JIRA_URL, JIRA_USERNAME and JIRA_API_TOKEN in a file another tool keeps. No refresh: an API token doesn't expire like OAuth.
function createEnvFileAuth({ file }) {
  let cache = null, used = null;
  function read() {
    let st, text;
    try { st = fs.statSync(file); } catch { throw new SignInNeeded('none'); }
    const sig = `${st.mtimeMs}:${st.size}`;
    if (cache && cache.sig === sig) return cache;
    try { text = fs.readFileSync(file, 'utf8'); } catch { throw new SignInNeeded('none'); }
    const v = parseEnv(text);
    if (!v.JIRA_URL || !v.JIRA_USERNAME || !v.JIRA_API_TOKEN) throw new SignInNeeded('envFile');
    return (cache = { sig, base: stripSlash(v.JIRA_URL), user: v.JIRA_USERNAME, token: v.JIRA_API_TOKEN });
  }
  return {
    kind: 'envFile',
    baseUrl: () => read().base,
    siteUrl: () => read().base,
    wikiBaseUrl: () => read().base + '/wiki',
    confluenceAccess: () => 'full',
    confluenceFiles: () => true,
    async header() { const c = read(); used = c.token; return 'Basic ' + Buffer.from(`${c.user}:${c.token}`).toString('base64'); },
    async onUnauthorized() { return read().token !== used; },
    describe: () => 'token file',
    email() { try { return read().user; } catch { return null; } },
  };
}

// The token-file setting: OAuth JSON (first non-blank char `{`) or an env file. The format is decided from the file on every use.
function createFileAuth(opts) {
  const oauth = createTokenFileAuth(opts), env = createEnvFileAuth({ file: opts.file });
  let sig = null, cur = oauth;
  function pick() {
    let st;
    try { st = fs.statSync(opts.file); } catch { return cur; } // the delegate reports the missing file
    const k = `${st.mtimeMs}:${st.size}`;
    if (k !== sig) {
      try { cur = /^\s*\{/.test(fs.readFileSync(opts.file, 'utf8')) ? oauth : env; sig = k; } catch { /* keep the last format */ }
    }
    return cur;
  }
  return {
    get kind() { return cur.kind; },
    baseUrl: () => pick().baseUrl(),
    siteUrl: () => pick().siteUrl(),
    wikiBaseUrl: () => pick().wikiBaseUrl(),
    confluenceAccess: () => pick().confluenceAccess(),
    confluenceFiles: () => pick().confluenceFiles(),
    header: () => pick().header(),
    onUnauthorized: (sent) => pick().onUnauthorized(sent),
    renewNow: () => oauth.renewNow(),   // an env file is never kept
    describe: () => cur.describe(),
    email: () => (cur.email ? cur.email() : null),
    keptBy: () => (cur.keptBy ? cur.keptBy() : ''),
  };
}

module.exports = { SignInNeeded, oldLockDir,createApiTokenAuth, createTokenFileAuth, createEnvFileAuth, createFileAuth, runCommand, REFRESH_MARGIN_S, REFRESH_TIMEOUT_MS };
