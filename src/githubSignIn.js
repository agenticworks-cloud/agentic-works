'use strict';
// GitHub's sign-in without a terminal (0.5.18; Sean, 2026-11-25: "do we have to use the terminal?"). gh's own device
// sign-in, run with no terminal and no input, asks nothing: it prints a one-time code and GitHub's device page, then
// waits until the code is approved there. The code is read from its output for the page (Copy code & open), and once
// gh is done `gh auth setup-git` makes git use the sign-in over HTTPS (the "Authenticate Git with your GitHub
// credentials?" question, answered yes). gh keeps the token; it is never read, logged or shown here.
//
// gh makes the account it signs in the one it uses (its default), so a second account would quietly take the first one's
// place in every gh command, and in git. Each sign-in here sets gh back to the one it used (note 110, "GitHub accounts"):
// its accounts are read before, and once GitHub has the code gh is asked which one it uses, from its own file. One that is
// stopped just as gh gets the account, by Cancel or the end of the code's life, has gone through: gh has it, and uses it.
//
// run() resolves to { ok: true, add, want, gitSetUp, login, known, before, kept }: as asked (`want`: the account gh used,
// for one asked for no account by name), whether git uses the sign-in, the account GitHub signed in ('' when gh doesn't
// say), whether gh had it already, the one gh used before ('' for none), and whether gh uses that one still; else to
// { ok: false, add, want } with `error`, or with `cancelled: true`. state.phase is starting → code → finishing → done (or
// failed, cancelled), and onUpdate hears each change. In place of code, nocode (1.1.14): gh has shown GitHub's page but no
// code that could be read here (a wording of gh's not known yet), so gh waits on a code the person wasn't shown. The page
// then says so, and offers GitHub's page and Cancel.

const { runGh, readAccounts, usedAccount, changeAccount, NO_GH } = require('./ghAccounts');

const DEVICE_URL = 'https://github.com/login/device';
const LOGIN_ARGS = ['auth', 'login', '--hostname', 'github.com', '--git-protocol', 'https', '--web'];
// For another account than the one gh uses, git stays as that one has it: its protocol is one for all of a host's accounts
const ADD_ARGS = ['auth', 'login', '--hostname', 'github.com', '--web'];
const SETUP_GIT_ARGS = ['auth', 'setup-git', '--hostname', 'github.com'];
const LIMIT_MS = 16 * 60 * 1000;   // GitHub's device codes last 15 minutes
// The code is the first one on a line that says "one-time code", however the line goes on. gh words it more than one
// way: "First copy your one-time code: XXXX-XXXX" when the person is to copy it, "One-time code (XXXX-XXXX) copied to
// clipboard" when gh has (its default from 2.101, so what a Mac prints), and with color forced on the code sits
// inside escapes. 1.1.13 knew the first wording only: with the second the page stayed on "Starting…" (1.1.14).
// Only a code of GitHub's own shape is one: four and four, with no more of it before or after. A longer one is never
// cut down to that (Copy code & open would put the wrong code on the clipboard): it counts as a code not read.
const CODE = /[Oo]ne-time code[^\n]*?(?<![A-Z0-9-])([A-Z0-9]{4}-[A-Z0-9]{4})(?![A-Z0-9-])/;
const PAGE = /https:\/\/github\.com\/login\/device\b[^\s]*/;
const GIT_NOT_SET_UP = "Signed in to GitHub, but git isn't set up to use it: run gh auth setup-git in a terminal.";
const SWITCH_FIRST = 'Switch accounts on github.com first, then try again.';
/** What a page says while a sign-in runs, by its phase. */
const WAIT_GITHUB = { starting: "Starting GitHub's sign-in…", code: 'Copy the code, then enter it on GitHub in your browser.',
  // gh waits on a code this page has none of to show (a wording of gh's not known here): gh from 2.101 copies the
  // code itself where it can, so pasting it on GitHub's page may well work; the page offers GitHub's, and Cancel
  nocode: "This page couldn't read the code gh printed. gh may have copied it for you: open GitHub and paste it there. If that doesn't work, cancel and run gh auth login in a terminal.",
  finishing: 'Setting up git to use your sign-in…' };

// gh's output → { userCode, verificationUri } once the code is in it; only GitHub's own device page is taken
function parseDevice(text) {
  const c = CODE.exec(text || '');
  if (!c) return null;
  const p = PAGE.exec(text);
  return { userCode: c[1], verificationUri: p ? p[0] : DEVICE_URL };
}

// gh's last line worth showing: not the code's lines, not blank
function lastLine(text) {
  const lines = String(text || '').split(/\r?\n/).map((l) => l.trim())
    .filter((l) => l && !CODE.test(l) && !/github\.com\/login\/device/.test(l));
  return lines.length ? lines[lines.length - 1].slice(0, 300) : '';
}

/** What a sign-in that went through (run's result) leaves to say: '' for nothing. `change`: with how to have gh use the
 *  account added, where nothing in sight does that. */
function signedInText({ gitSetUp, add, want, login, known, before, kept }, { change = false } = {}) {
  if (!kept) return `${login && !known ? `Added ${login}, but ` : ''}gh and git couldn't be set back to ${before}: press Make Default beside ${before} on the Connections page.`;
  if (want && login && login !== want) return `GitHub signed in ${login}, not ${want}. ${SWITCH_FIRST}`;
  if (add && known) return `GitHub signed in ${login} again, which is here already. ${SWITCH_FIRST}`;
  if (!gitSetUp) return GIT_NOT_SET_UP;
  if (!add || !before) return '';
  const how = change && login ? ` To have them use ${login}, press Make Default beside it on the Connections page.` : '';
  return `${login ? `Added ${login}` : 'Signed in'}. gh and git keep using ${before}.${how}`;
}

class GithubSignIn {
  // `spawn`: child_process.spawn (a fake in tests); `onUpdate(state)`: each phase change; `limitMs`: the code's life;
  // `add`: for another account than those gh has (＋ Add a GitHub account…); `want`: for one it has (its own Sign In),
  // with neither for the one gh uses, if any. The words afterwards go by these
  constructor({ spawn, onUpdate = () => {}, limitMs = LIMIT_MS, add = false, want = '' }) {
    this.spawn = spawn;
    this.onUpdate = onUpdate;
    this.limitMs = limitMs;
    this.asked = { add, want };
    this.state = { phase: 'starting', code: null };
    this.done = null;
    this.child = null;
    this.cancelled = false;
    this.expired = false;
  }

  set(phase, code = null) {
    this.state = { phase, code };
    try { this.onUpdate(this.state); } catch { /* a listener's error is its own */ }
  }

  run() {
    if (!this.done) this.done = this.signIn();
    return this.done;
  }

  // Once GitHub has the code (finishing) there is nothing left to stop: gh has the account, and git and gh's default are
  // being put right
  cancel() {
    if (!['starting', 'code', 'nocode'].includes(this.state.phase)) return;
    this.cancelled = true;
    if (this.child) this.child.kill();
  }

  // gh's own sign-in, to its end or the code's: { code, output, error }
  async login(args) {
    const timer = setTimeout(() => { this.expired = true; if (this.child) this.child.kill(); }, this.limitMs);
    if (timer.unref) timer.unref();   // nothing else waits on it: it never keeps a process alive by itself
    try {
      return await runGh(this.spawn, args, {
        onChild: (child) => { this.child = child; },
        onText: (output) => {
          if (!['starting', 'nocode'].includes(this.state.phase)) return;
          const code = parseDevice(output);
          if (code) this.set('code', code);
          // GitHub's page with no code read: gh waits on a code nobody was shown (said once; a code may still come)
          else if (this.state.phase === 'starting' && PAGE.test(output)) this.set('nocode');
        },
      });
    } finally {
      clearTimeout(timer);
    }
  }

  end(phase, result) {
    this.set(phase);
    return { ok: phase === 'done', ...this.asked, ...result };
  }

  // Why no sign-in is begun, from what gh has; '' when one may be
  refusal(had) {
    if (!had.accounts) return `GitHub's sign-in couldn't start: ${had.why}. Try again.`;
    if (this.asked.add && had.single) return `This gh holds one account only, and has ${had.accounts[0].login}. Update gh to 2.40 or later, then try again.`;
    return '';
  }

  // Why gh's sign-in didn't go through, from how it ended
  failure(r) {
    if (this.expired) return 'The code expired before GitHub had it. Try again.';
    if (r.error && r.error.code === 'ENOENT') return NO_GH;
    if (r.error && r.code === null && !r.output) return `GitHub's sign-in couldn't start: ${r.error.message}`;
    // after a code that wasn't read, none of gh's lines: which one holds the code isn't known
    const why = this.state.phase === 'nocode' ? '' : lastLine(r.output);
    return why ? `GitHub's sign-in didn't finish: ${why}` : `GitHub's sign-in didn't finish (gh exited with ${r.code}).`;
  }

  async signIn() {
    if (this.cancelled) return this.end('cancelled', { cancelled: true });
    const had = await readAccounts(this.spawn, { onChild: (child) => { this.child = child; } });
    if (this.cancelled) return this.end('cancelled', { cancelled: true });
    const refused = this.refusal(had);
    if (refused) return this.end('failed', { error: refused });
    const used = (had.accounts.find((a) => a.active) || { login: '' }).login, want = this.asked.want || (this.asked.add ? '' : used);
    // an older gh holds one account: another sign-in takes its place, and there is none to go back to
    const before = had.single ? '' : used, beside = before !== '' && want !== before;

    const r = await this.login(beside ? ADD_ARGS : LOGIN_ARGS);
    if (r.code === 0) this.set('finishing');
    // Ended otherwise, or stopped, gh may have the account all the same, once it had a code to give: it uses it then
    const login = r.code === 0 || this.state.phase !== 'starting' ? await usedAccount(this.spawn) : '';
    if (r.code !== 0) {
      if (!login || login === used) return this.cancelled ? this.end('cancelled', { cancelled: true }) : this.end('failed', { error: this.failure(r) });
      this.set('finishing');
    }
    // First of all, as whatever runs gh or git in the meantime does it as the new account; and also when gh doesn't say
    // who was signed in
    const kept = !before || login === before || !(await changeAccount(this.spawn, 'default', before));
    const gitSetUp = beside || (await runGh(this.spawn, SETUP_GIT_ARGS, {})).code === 0;
    return this.end('done', { want, gitSetUp, login, known: had.accounts.some((a) => a.login === login), before, kept });
  }
}

module.exports = { GithubSignIn, parseDevice, signedInText, LOGIN_ARGS, ADD_ARGS, SETUP_GIT_ARGS, DEVICE_URL, GIT_NOT_SET_UP, WAIT_GITHUB };
