'use strict';
// The company's address in git. With the company file's email.gitOrgs (src/company.js), the address the email step saves
// (src/getStarted.js) is the one git commits with in repos whose remote is on one of those GitHub organizations; every
// other repo keeps git's default. The address is kept in a file of Agentic Works' own, ~/.config/agentic-works/
// company.gitconfig, rewritten at each save. The global config git writes (`git config --global`: ~/.gitconfig, or
// $XDG_CONFIG_HOME/git/config when only that one exists) gets, once and at its end, a rule for each organization
// and form of remote that includes that file: includeIf "hasconfig:remote.*.url:<pattern>". The last address git
// reads wins, so a save moves the rules to the end again when something that may set one (a user.email, an include)
// has come after them. Nothing else in the global config changes, but for one case: git with no address at all (none
// in its config, no EMAIL), no other file included anywhere it reads its config, and user.useConfigOnly not set, gets
// the saved one as its default, which then follows a later save while it is still the one saved before. Then git is
// asked what a commit in each organization's repos carries. Git reads the rules from 2.36; an older git ignores them,
// so they are written anyway and work once git is updated. One save at a time on the machine (a lock file of Agentic
// Works' own, beside its file, as two windows may start at once), and a config another git has locked is waited on a
// moment. Never throws: { ok: false, error } instead. (Design: docs/notes/101-agentic-works.md, "The company's
// address in git".)
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { execFile } = require('node:child_process');

const OWN = ['.config', 'agentic-works', 'company.gitconfig'];
const INCLUDE = '~/.config/agentic-works/company.gitconfig';   // as the rules name it: git puts the home in
const INCLUDE_RE = '^' + INCLUDE.replace(/[.*+?^$()[\]{}|\\]/g, '\\$&') + '$';   // that value, for a git config value pattern
const FIRST = [2, 36];   // the first git that reads includeIf "hasconfig:remote.*.url:..."
const LOCK_WAITS_MS = [250, 250, 250];   // a config another git holds locked: written again after these waits
const SAVING = 'company.gitconfig.saving';   // Agentic Works' own lock, beside its file: one save at a time on the machine
const SAVING_WAIT_MS = 10000;   // another window's save is waited on for up to this, then the save goes ahead
const SAVING_STALE_MS = 30000;   // a lock older than this is a window's that stopped mid-save, and is taken over
const HEADER = "# Agentic Works writes this file from the address saved in Get started: your commits use it in your company's\n"
  + '# repos (the rules in your global git config that include this file name them). Saving another address there\n'
  + '# rewrites this file.\n';

// an organization's name in any case, as GitHub takes it in any: acme-co, [aA][cC][mM][eE]-[cC][oO]
const anyCase = (org) => org.replace(/[a-z]/gi, (c) => `[${c.toLowerCase()}${c.toUpperCase()}]`);
// The forms of a remote on GitHub organization `org`: https, with a user or a token before the host too; and ssh, as
// ssh:// or <user>@<host>: (or <host>: alone), on any host, so that an ssh alias (github.com-work) counts, and so, as
// an alias can't be told from another host, does an organization of that name elsewhere.
function patterns(org) {
  const o = anyCase(org);
  return [`https://github.com/${o}/**`, `https://*@github.com/${o}/**`, `ssh://*/${o}/**`, `*:${o}/**`];
}
const ruleKey = (pattern) => `includeIf.hasconfig:remote.*.url:${pattern}.path`;
// a key as git config lists it: the section's and the variable's names in lower case
const listed = (key) => `includeif${key.slice('includeIf'.length)}`;
// a config entry that may set an address: a user.email, or a file included (but Agentic Works' own)
const setsAddress = ([k, v]) => k === 'user.email' || (/^include(if\..*)?\.path$/.test(k) && v !== INCLUDE);

// git's answer: { code, out, err }, code 'ENOENT' when there is no git to run
function run(git, args, opts) {
  return new Promise((resolve) => {
    execFile(git, args, { ...opts, encoding: 'utf8', timeout: 15000, windowsHide: true }, (e, out, err) => {
      const code = !e ? 0 : e.code === 'ENOENT' ? 'ENOENT' : typeof e.code === 'number' ? e.code : -1;
      resolve({ code, out: String(out || '').trim(), err: String(err || '').trim() });
    });
  });
}
// a write to git's config: done again a moment later while another git holds the config locked
async function write(git, args, opts) {
  for (let i = 0; ; i++) {
    const r = await run(git, args, opts);
    if (r.code === 0 || i >= LOCK_WAITS_MS.length || !/could not lock config file/.test(r.err)) return r;
    await new Promise((resolve) => setTimeout(resolve, LOCK_WAITS_MS[i]));
  }
}
// what went wrong, in git's words: its last error, else its last line that isn't a hint, without "error: " and such
function why(r) {
  const lines = r.err.split('\n').map((l) => l.trim()).filter(Boolean);
  const said = lines.filter((l) => /^(error|fatal): /.test(l)).pop() || lines.filter((l) => !/^hint:/.test(l)).pop();
  return said ? said.replace(/^(error|fatal|warning): /, '') : `git stopped (${r.code})`;
}
// a value git may not have: '' when it has none (exit 1), else an error
async function value(git, args, opts) {
  const r = await run(git, args, opts);
  if (r.code === 0) return { value: r.out };
  if (r.code === 1) return { value: '' };
  return { error: why(r) };
}
// the entries of a git config -z --get-regexp: [key, value]
async function entries(git, args, opts) {
  const r = await value(git, args, opts);
  if (r.error) return r;
  return { list: r.value.split('\0').filter(Boolean).map((e) => { const i = e.indexOf('\n'); return i < 0 ? [e, ''] : [e.slice(0, i), e.slice(i + 1)]; }) };
}

// Agentic Works' own lock, holding the pid of the window that took it: taken by creating it; waited on while another
// window's save runs; taken over from a window that stopped mid-save (by the lock's own age, not that of what it may
// link to; one from the future too, the clock set back since). true once held; false when it couldn't be had, and the
// save goes ahead without it. Every way round the loop but a takeover waits, and takeovers are few, so it always ends.
async function takeLock(lock) {
  const until = Date.now() + SAVING_WAIT_MS;
  for (let takeovers = 0; ;) {
    try { fs.writeFileSync(lock, `${process.pid}\n`, { flag: 'wx' }); return true; } catch (e) { if (e.code !== 'EEXIST') return false; }
    let age = 0;   // gone meanwhile: taken at the next try
    try { age = Date.now() - fs.lstatSync(lock).mtimeMs; } catch (e) { if (e.code !== 'ENOENT') return false; }
    if (Math.abs(age) > SAVING_STALE_MS && takeovers++ < 3) {
      // unlinked, not rmSync'd: Node 23's rmSync({ force }) leaves a link to nothing where it is
      try { fs.unlinkSync(lock); } catch (e) { if (e.code !== 'ENOENT') return false; }
      continue;
    }
    if (Date.now() >= until) return false;
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
}
// The lock let go of, while it is still this window's: one taken over meanwhile (a save that ran past SAVING_STALE_MS)
// is the other window's now
function dropLock(lock) {
  try { if (fs.readFileSync(lock, 'utf8') === `${process.pid}\n`) fs.unlinkSync(lock); } catch (_) { /* gone */ }
}

// git before 2.36, from `git --version` ("git version 2.34.1"); one it can't read is taken to be new enough
function tooOld(version) {
  const m = /(\d+)\.(\d+)/.exec(String(version || ''));
  if (!m) return false;
  const [major, minor] = [Number(m[1]), Number(m[2])];
  return major < FIRST[0] || (major === FIRST[0] && minor < FIRST[1]);
}

async function apply(address, orgs, { home = os.homedir(), env = process.env, git = 'git' }) {
  const file = path.join(home, ...OWN);
  const dir = path.dirname(file);
  const temp = `${file}.${process.pid}.tmp`;
  const lock = path.join(dir, SAVING);
  let locked = false;
  let defaultSet = false;
  const failed = (error) => (defaultSet ? { ok: false, error, defaultSet } : { ok: false, error });
  try {
    fs.mkdirSync(dir, { recursive: true });
    locked = await takeLock(lock);
    // run outside any repo, so that git's default is its own and not a repo's
    const opts = { cwd: dir, env: { ...env, GIT_CEILING_DIRECTORIES: path.dirname(dir) } };
    const v = await run(git, ['--version'], opts);
    if (v.code === 'ENOENT') return failed('git is not installed');
    if (v.code !== 0) return failed(why(v));

    // what git has now: the address saved before (none from a file git can't read, as it is rewritten anyway); git's
    // default outside any repo, and the global config's own; whether the person wants none; and the files included
    // anywhere git reads its config outside a repo (`--global` reads only the one global file it writes; git reads
    // both)
    const before = fs.existsSync(file) ? await value(git, ['config', '--file', file, '--get', 'user.email'], opts) : { value: '' };
    const saved = before.error ? '' : before.value;
    const any = await value(git, ['config', '--get', 'user.email'], opts);
    const global = await value(git, ['config', '--global', '--get', 'user.email'], opts);
    const only = await value(git, ['config', '--bool', '--get', 'user.useConfigOnly'], opts);
    const includes = await entries(git, ['config', '-z', '--get-regexp', '^(include|includeif\\..*)\\.path$'], opts);
    const error = any.error || global.error || only.error || includes.error;
    if (error) return failed(error);

    // the address, in its own file: written beside it, then put in its place
    fs.writeFileSync(temp, HEADER);
    const w = await write(git, ['config', '--file', temp, 'user.email', address], opts);
    if (w.code !== 0) return failed(why(w));
    fs.renameSync(temp, file);
    let changed = saved !== address;   // what git does changed: the address, git's default, or a rule written

    // git's default: set when git has none, and followed while it is the address saved before. Not when the person
    // includes other files (by folder, say, which apply in some repos only: a default would override them in all), or
    // wants none (user.useConfigOnly).
    const theirs = only.value === 'true' || includes.list.some(([, p]) => p !== INCLUDE);
    if (!theirs && ((!any.value && !env.EMAIL) || (saved && global.value === saved))) {
      defaultSet = true;
      if (global.value !== address) {
        const d = await write(git, ['config', '--global', 'user.email', address], opts);
        if (d.code !== 0) defaultSet = false;
        else changed = true;
      }
    }

    // the rules, at the end of the global config git writes, as the last address git reads wins: one missing is
    // added; all move to the end when something that may set an address has come after one of them (the person's
    // user.email or include, or git's default just written where there was no [user]); one written twice (two windows
    // saving at once) is made one. Removing a rule's lines takes its emptied section out.
    const keys = [...new Set(orgs.flatMap((org) => patterns(org).map(ruleKey)))];
    const mine = new Set(keys.map(listed));
    // the global config's entries in order (none without the file), and whether one that may set an address comes
    // after one of the rules
    const listGlobal = () => entries(git, ['config', '--global', '-z', '--get-regexp', '.'], opts);
    const behind = (list) => { const first = list.findIndex(([k, p]) => p === INCLUDE && mine.has(k)); return first >= 0 && list.slice(first + 1).some(setsAddress); };
    const listing = await listGlobal();
    if (listing.error) return failed(listing.error);
    const move = behind(listing.list);
    for (const key of keys) {
      const count = listing.list.filter(([k, p]) => k === listed(key) && p === INCLUDE).length;
      if (count === 1 && !move) continue;
      if (count) {
        const u = await write(git, ['config', '--global', '--unset-all', key, INCLUDE_RE], opts);
        if (u.code !== 0 && u.code !== 5) return failed(why(u));   // 5: none there to take out
      }
      const a = await write(git, ['config', '--global', '--add', key, INCLUDE], opts);
      if (a.code !== 0) return failed(why(a));
      changed = true;
    }
    // a rule that couldn't be moved: a comment beside its section keeps the header when its line is taken out, and
    // git adds the line under it again
    let stuck = false;
    if (move) {
      const again = await listGlobal();
      stuck = !again.error && behind(again.list);
    }

    // what a commit in each organization's repos carries now, where git reads the rules
    const result = { ok: true, orgs: [...orgs], defaultSet, tooOld: tooOld(v.out), version: v.out, changed };
    if (stuck) result.stuck = true;
    if (!result.tooOld) {
      const shadowed = { orgs: [], by: '' };
      for (const org of orgs) {
        const p = await value(git, ['-c', `remote.origin.url=https://github.com/${org}/x.git`, 'config', '--get', 'user.email'], opts);
        if (p.value && p.value !== address) { shadowed.orgs.push(org); shadowed.by = shadowed.by || p.value; }
      }
      if (shadowed.orgs.length) result.shadowed = shadowed;
    }
    return result;
  } catch (e) {
    return failed(e && e.message ? e.message : String(e));
  } finally {
    try { fs.rmSync(temp, { force: true }); } catch (_) { /* no folder for it */ }
    if (locked) dropLock(lock);
  }
}

// One save at a time in this window (a double click), before the lock that keeps one at a time on the machine.
let queue = Promise.resolve();

// `address` (the saved one) for `orgs`' repos. `home`, `env` and `git` (the program) are for tests. null with no
// organizations: nothing to do, nothing written. Else { ok: true, orgs, defaultSet, tooOld, version, changed, stuck?,
// shadowed? } or { ok: false, error, defaultSet? }. defaultSet: git's default is this address, set here; changed: what
// git does changed (the address, git's default, or a rule written); stuck: a rule that couldn't be moved after what
// came after it; shadowed: { orgs, by }, the organizations whose repos commit as another address, `by`, from a setting
// git reads after the rules (one from the environment, say, or what came after a stuck rule).
function setCompanyGitAddress(address, orgs, options = {}) {
  if (!address || !Array.isArray(orgs) || !orgs.length) return Promise.resolve(null);
  const done = queue.then(() => apply(address, orgs, options));
  queue = done.catch(() => {});
  return done;
}

// a, b and c
const list = (xs) => (xs.length < 2 ? xs.join('') : `${xs.slice(0, -1).join(', ')} and ${xs[xs.length - 1]}`);

// The line Get started shows under the email box once saved: what git does with the address now ('' for nothing done).
// A stuck rule comes before a shadowed one, as the address after a stuck https rule is what git's answer shows.
function gitAddressLine(result, address) {
  if (!result) return '';
  // git's default became the address: said after a line that names it, else as a sentence of its own
  const alsoOther = result.defaultSet ? ' Git has no other address of yours, so your other repos use it too.' : '';
  const nowDefault = result.defaultSet ? ` Git's default is ${address} now.` : '';
  if (!result.ok) return `Git: your address isn't set for your company's repos (${result.error}).${nowDefault}`;
  const repos = `your commits in ${list(result.orgs)} repos use ${address}.`;
  const number = (/\d+(\.\d+)+/.exec(String(result.version || '')) || [''])[0];
  if (result.tooOld) return `Git ${number} is too old to tell repos apart by their remote: from git 2.36, ${repos}${alsoOther}`;
  if (result.stuck) {
    return `Git: a user.email or include after the rules for ${list(result.orgs)} repos in your global git config may win over`
      + ` them, and they couldn't all be moved after it. Move the [includeIf] sections whose path is ${INCLUDE} to the end of`
      + ` that file.${nowDefault}`;
  }
  if (result.shadowed) {
    return `Git: your commits in ${list(result.shadowed.orgs)} repos still use ${result.shadowed.by}: another git setting wins over`
      + ` the rule.${nowDefault}`;
  }
  return `Git: ${repos}${alsoOther}`;
}

module.exports = { setCompanyGitAddress, gitAddressLine, tooOld };
