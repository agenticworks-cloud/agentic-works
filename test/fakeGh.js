'use strict';
// A fake child_process.spawn for gh (Agentic Works' spawnGh option): each call makes a child the test drives (out, err,
// exit, fail); every call is recorded. Nothing runs the machine's own gh.
const { EventEmitter } = require('node:events');

function fakeSpawn() {
  const calls = [];
  const spawn = (cmd, args, opts) => {
    const child = new EventEmitter();
    child.stdout = new EventEmitter();
    child.stderr = new EventEmitter();
    child.killed = false;
    child.kill = () => { child.killed = true; setImmediate(() => child.emit('close', null, 'SIGTERM')); return true; };
    child.out = (t) => child.stdout.emit('data', Buffer.from(t));
    child.err = (t) => child.stderr.emit('data', Buffer.from(t));
    child.exit = (code) => child.emit('close', code, null);
    child.fail = (code) => { const e = new Error(`spawn ${cmd} ${code}`); e.code = code; child.emit('error', e); };
    calls.push({ cmd, args, opts, child });
    return child;
  };
  return { spawn, calls };
}

const CODE_TEXT = '\n! First copy your one-time code: AB12-CD34\nOpen this URL to continue in your web browser: https://github.com/login/device\n';

// The other ways gh words the code's lines: gh's own output, byte for byte (2026-11-28), with the code replaced.
// From 2.101 gh copies the code to the clipboard itself unless told not to, and says so in place of CODE_TEXT's line;
// this is what a Mac prints (2.106.0).
const COPIED_TEXT ='\n! One-time code (AB12-CD34) copied to clipboard\nOpen this URL to continue in your web browser: https://github.com/login/device\n';
// It tried to copy and couldn't (2.106.0, no clipboard tool): it says why, then CODE_TEXT's lines.
const COPY_FAILED_TEXT ='\n! Failed to copy one-time code to clipboard\n'
  + '  No clipboard utilities available. Please install xsel, xclip, wl-clipboard or Termux:API add-on for termux-clipboard-get/set.\n'
  + '! First copy your one-time code: AB12-CD34\nOpen this URL to continue in your web browser: https://github.com/login/device\n';
// With color forced on (CLICOLOR_FORCE=1 in the person's environment) the code sits inside escapes, in either wording
// (2.45.0, then 2.106.0).
const COLOR_TEXT ='\n\x1b[0;33m!\x1b[0m First copy your one-time code: \x1b[0;1;39mAB12-CD34\x1b[0m\n'
  + '\x1b[0;1;39mOpen this URL\x1b[0m to continue in your web browser: https://github.com/login/device\n';
const COPIED_COLOR_TEXT = '\n\x1b[0;33m!\x1b[0m One-time code (\x1b[0;1;39mAB12-CD34\x1b[0m) copied to clipboard\n'
  + '\x1b[0;1;39mOpen this URL\x1b[0m to continue in your web browser: https://github.com/login/device\n';

// Not gh's words: a line for the code that nothing here knows, as "copied to clipboard" was to 1.1.13. GitHub's page
// is there, so gh is waiting on a code the person was never shown.
const UNREAD_TEXT = '\n! Enter the code AB12-CD34 on GitHub\nOpen this URL to continue in your web browser: https://github.com/login/device\n';

/**
 * What `gh auth status --hostname github.com` prints (2.45.0's words, 2026-12-29), for accounts given as [login, { active,
 * says, from }]: whether gh uses it, how its check went, and where its token is. With { color: true } first, as printed
 * with color forced on.
 */
function statusText(...given) {
  const color = given[0] && given[0].color === true;
  const bold = (t) => (color ? `\x1b[0;1;39m${t}\x1b[0m` : t), mark = (t, n) => (color ? `\x1b[0;${n}m${t}\x1b[0m` : t);
  const accounts = given.filter(Array.isArray).map(([login, { active = false, says = 'Logged in to', from = 'keyring' } = {}]) => {
    const ok = says === 'Logged in to';
    return `  ${ok ? mark('✓', 32) : mark('X', 31)} ${says} github.com account ${bold(login)} (${from})\n  - Active account: ${bold(String(active))}\n`
      + (ok ? `  - Git operations protocol: ${bold('https')}\n  - Token: ${bold('gho_****')}\n  - Token scopes: ${bold("'gist', 'read:org', 'repo'")}\n`
        : says.startsWith('Timeout') ? '' : `  - The token in ${from} is invalid.\n  - To re-authenticate, run: ${bold('gh auth login -h github.com')}\n  - To forget about this account, run: ${bold(`gh auth logout -h github.com -u ${login}`)}\n`);
  });
  return `${bold('github.com')}\n${accounts.join('\n')}`;
}

/**
 * A gh with accounts of its own: `users`, in its order, `used`, the one it uses, and `refused`, those whose token GitHub
 * refuses. It answers by itself, in the next turn, but for a sign-in, which the test drives: `login()` is the last one's
 * child, `gets(name)` is what gh does once GitHub has the code (it keeps the account, and uses it), and `signsIn(name)`
 * that and the end of it. `git`: how often it was made git's helper. `fails`: what it answers to a command instead, by the
 * command's first two words: [code, text], [name] of the error with which it can't be started, or a function that gives
 * one of these, or nothing for its own answer; `holds`: the commands it answers only once `answers()` is called.
 */
function ghWith(users = [], { used = users[0] || '', refused = [] } = {}) {
  const { spawn, calls } = fakeSpawn();
  const gh = { calls, users: [...users], used, refused, git: 0, fails: {}, holds: [], held: [] };
  const known = (login, then) => { if (!gh.users.includes(login)) return [1, `not logged in to github.com account ${login}\n`]; then(); return [0, '']; };
  const does = {
    'auth status': () => (!gh.users.length ? [1, 'You are not logged into any accounts on github.com. To log in, run: gh auth login\n']
      : [gh.users.some((u) => gh.refused.includes(u)) ? 1 : 0, statusText(...gh.users.map((u) => [u, { active: u === gh.used, ...(gh.refused.includes(u) && { says: 'Failed to log in to' }) }]))]),
    'config get': () => (gh.used ? [0, `${gh.used}\n`] : [1, 'could not find key "user"\n']),
    'auth switch': (login) => known(login, () => { gh.used = login; }),
    'auth logout': (login) => known(login, () => { gh.users = gh.users.filter((u) => u !== login); if (gh.used === login) gh.used = gh.users[0] || ''; }),
    'auth setup-git': () => { gh.git += 1; return [0, '']; },
  };
  gh.spawn = (cmd, args, opts) => {
    const child = spawn(cmd, args, opts), name = args.slice(0, 2).join(' ');
    if (name === 'auth login') return child;
    const answer = () => {
      if (child.killed) return;
      const own = gh.fails[name];
      const [code, text] = (typeof own === 'function' ? own(args) : own) || does[name](args[args.indexOf('--user') + 1]);
      if (typeof code === 'string') { child.fail(code); child.exit(-2); return; }
      if (text) child.out(text);
      child.exit(code);
    };
    if (gh.holds.includes(name)) gh.held.push(answer); else setImmediate(answer);
    return child;
  };
  gh.answers = () => { gh.holds = []; for (const answer of gh.held.splice(0)) answer(); };
  gh.did = () => calls.map((c) => c.args.slice(0, 2).join(' '));
  gh.login = () => calls.filter((c) => c.args[1] === 'login').at(-1).child;
  gh.gets = (login) => { if (!gh.users.includes(login)) gh.users.push(login); gh.refused = gh.refused.filter((u) => u !== login); gh.used = login; };
  gh.signsIn = (login) => { gh.gets(login); gh.login().exit(0); };
  return gh;
}

/** A few turns of node's own, for what answers in the next one to have led to all it leads to. */
const settle = async (turns = 12) => { for (let i = 0; i < turns; i++) await new Promise((r) => setImmediate(r)); };

/**
 * setTimeout in a test's hands while `fn(timers)` runs: `timers` has each one begun, { ms, run, held, cleared }: `run()`
 * is its time come, `held` whether it keeps node running.
 */
async function withTimers(fn) {
  const real = { setTimeout, clearTimeout }, timers = [];
  global.setTimeout = (run, ms) => { const t = { ms, run, held: true, cleared: false, unref: () => { t.held = false; } }; timers.push(t); return t; };
  global.clearTimeout = (t) => { if (t) t.cleared = true; };
  try { return await fn(timers); } finally { Object.assign(global, real); }
}

module.exports = { fakeSpawn, ghWith, settle, CODE_TEXT, COPIED_TEXT, COPY_FAILED_TEXT, COLOR_TEXT, COPIED_COLOR_TEXT, UNREAD_TEXT, statusText, withTimers };
