'use strict';
// How far a copy's branch is behind GitHub, and the pull its ↓ runs: which branch on GitHub it goes with, how the
// commits are counted, when GitHub is asked, and that a pull only ever moves the branch forward. Real git in a temporary
// folder: a bare repo is GitHub's acme/widgets, lee's clone pushes to it, and `copy` is the one here, with an SSH address.
// git may use no protocol but its own files, so nothing here can reach the network.
const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const childProcess = require('child_process');
const { runProcess } = require('../src/accounts.js');
const { GitHubError } = require('../src/github.js');
const { createBehind } = require('../src/behind.js');
const { behindText } = require('../src/pullWords.js');

process.exitCode = 1;   // cleared at the end: a promise never kept would end the process quietly, as if all had passed

const TOKEN = 'gho_secret';
const B64 = Buffer.from('x-access-token:' + TOKEN).toString('base64');
const SSH = 'git@github.com:acme/widgets.git', HTTPS = 'https://github.com/acme/widgets.git';
const MIN = 60000;
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'gannet-behind-'));
// the window a desktop has git ask for a password in: here it notes what it was asked, and at the end that is nothing
const ASK = path.join(tmp, 'ask.sh'), ASKED = path.join(tmp, 'asked');
fs.writeFileSync(ASK, `#!/bin/sh\necho "$1" >> '${ASKED}'\nexit 1\n`, { mode: 0o755 });
const KEPT = { GIT_CONFIG_GLOBAL: '/dev/null', GIT_CONFIG_NOSYSTEM: '1', GIT_ALLOW_PROTOCOL: 'file', SSH_ASKPASS: ASK };
const env = { ...process.env, ...KEPT, GIT_ASKPASS: '', GIT_AUTHOR_NAME: 't', GIT_AUTHOR_EMAIL: 't@t', GIT_COMMITTER_NAME: 't', GIT_COMMITTER_EMAIL: 't@t' };
const git = (cwd, ...a) => childProcess.execFileSync('git', a, { cwd, env, stdio: ['ignore', 'pipe', 'pipe'] }).toString().trim();
const tries = (cwd, ...a) => { try { return git(cwd, ...a); } catch { return null; } };
const write = (cwd, files) => { for (const [f, text] of Object.entries(files)) { fs.mkdirSync(path.dirname(path.join(cwd, f)), { recursive: true }); fs.writeFileSync(path.join(cwd, f), text); } };
const read = (cwd, f) => fs.readFileSync(path.join(cwd, f), 'utf8');
const commit = (cwd, msg, files = {}) => { write(cwd, files); if (Object.keys(files).length) git(cwd, 'add', '-A'); git(cwd, 'commit', '-q', '--allow-empty', '-m', msg); return git(cwd, 'rev-parse', 'HEAD'); };
const head = (cwd) => git(cwd, 'rev-parse', 'HEAD');
const until = async (test, what) => { for (let i = 0; i < 400; i++) { if (test()) return; await new Promise((r) => setTimeout(r, 10)); } throw new Error('never: ' + what); };

/**
 * A repo with its GitHub, its colleague and its copy, and the store looking at it. `asked`: what GitHub was asked;
 * `ran`: each git command run, with what matters of its environment and no more, so that no failure prints this machine's;
 * `token`: the account's, '' with none, and `kept`: the one read before, which is given again until it is forgotten.
 */
let worlds = 0;
const placesIn = (dir) => ({ bare: path.join(dir, 'github.git'), lee: path.join(dir, 'lee'), copy: path.join(dir, 'widgets') });
/** The three as every world starts, made once and copied for each. */
function firstWorld() {
  const dir = path.join(tmp, 'first'), { bare, lee, copy } = placesIn(dir);
  if (fs.existsSync(dir)) return dir;
  fs.mkdirSync(dir);
  git(dir, 'init', '-q', '--bare', '-b', 'develop', bare);
  git(dir, 'clone', '-q', bare, lee);
  commit(lee, 'one', { 'a.txt': 'one\n', 'b.txt': 'one\n' });
  git(lee, 'push', '-q', '-u', 'origin', 'HEAD:develop');
  git(dir, 'clone', '-q', bare, copy);
  git(copy, 'remote', 'set-url', 'origin', SSH);
  return dir;
}
function world(o = {}) {
  const dir = path.join(tmp, 'w' + (++worlds)), { bare, lee, copy } = placesIn(dir), first = firstWorld();
  fs.cpSync(first, dir, { recursive: true });
  write(lee, { '.git/config': read(lee, '.git/config').replace(first, dir) });
  const w = { dir, bare, lee, copy, t: 1e12, asked: [], ran: [], told: [], pulled: [], forgot: [], logged: [], token: TOKEN, kept: '', hold: null, fail: null, before: null, after: null };
  // lee's work: a commit pushed to a branch of GitHub's
  w.push = (msg, files = {}, branch = 'develop') => { const sha = commit(w.lee, msg, files); git(w.lee, 'push', '-q', 'origin', `HEAD:refs/heads/${branch}`); return sha; };
  const has = (sha) => tries(bare, 'cat-file', '-e', `${sha}^{commit}`) !== null;
  // `before` holds up a question, `after` an answer made already
  const answer = async (what, make) => {
    w.asked.push(what); if (w.before) await w.before(what);
    if (w.fail) throw w.fail;
    const said = make(); if (w.after) await w.after(what); return said;
  };
  const client = {
    branchTip: (owner, repo, name, have) => answer(['tip', `${owner}/${repo}`, name, have], () => tries(bare, 'rev-parse', '-q', '--verify', `refs/heads/${name}`)),
    commitsAhead: (owner, repo, base, tip) => answer(['ahead', `${owner}/${repo}`, base, tip], () => (has(base) && has(tip) ? Number(git(bare, 'rev-list', '--count', `${base}..${tip}`)) : null)),
  };
  w.run = (cmd, args, opts = {}) => {
    const given = { ...env, GIT_ASKPASS: undefined, ...(opts.env || {}), ...KEPT }, asSent = opts.env || {};
    const pairs = Array.from({ length: Number(asSent.GIT_CONFIG_COUNT) || 0 }, (_, i) => [asSent['GIT_CONFIG_KEY_' + i], asSent['GIT_CONFIG_VALUE_' + i]]);
    w.ran.push({ args: args.slice(2), signedIn: pairs.some(([, v]) => v === 'Authorization: Basic ' + B64), secret: Object.values(asSent).some((v) => String(v).includes(TOKEN) || String(v).includes(B64)),
      to: pairs.filter(([k]) => /insteadOf$/.test(k)), language: asSent.LANGUAGE, asks: asSent.GIT_TERMINAL_PROMPT !== '0' || asSent.GIT_ASKPASS !== '', hereOnly: asSent.GIT_NO_LAZY_FETCH === '1' });
    // the bare repo in GitHub's place: what is sent to acme/widgets over HTTPS goes there, and nothing else goes anywhere
    for (const [k, v] of Object.entries(given)) if (/^GIT_CONFIG_KEY_/.test(k) && v === `url.${HTTPS}.insteadOf`) given[k] = `url.${bare}.insteadOf`;
    return (w.runs || runProcess)(cmd, args, { ...opts, env: given });
  };
  w.store = createBehind({
    run: (...a) => w.run(...a), clientFor: (login) => { w.as = login; return client; }, now: () => w.t, log: (e) => w.logged.push(String(e)),
    accounts: { token: async (l) => { if (w.hold) await w.hold; w.kept = w.kept || w.token; if (l !== 'lee' || !w.kept) throw new GitHubError('auth', 401, 'signed out'); return w.kept; },
      forget: (l) => { w.forgot.push(l); if (l === 'lee') w.kept = ''; } }, ...o,
  });
  w.store.onChange((d) => w.told.push(d));
  w.store.onPulled((d) => w.pulled.push(d));
  w.look = () => w.store.look(copy, 'lee');
  w.last = () => w.store.last(copy);
  w.gitRan = (what) => w.ran.filter((r) => r.args.includes(what));
  return w;
}
/** lee's `sub`, a submodule, put on commit `sha`, for the next push. */
function link(w, sha) { fs.mkdirSync(path.join(w.lee, 'sub'), { recursive: true }); git(w.lee, 'update-index', '--add', '--cacheinfo', `160000,${sha},sub`); }
/** What the store says of a copy `count` commits behind (null: GitHub can't say how many), behind another branch's `of`. */
const shows = ({ count, of = '', ...o }) => ({ branch: 'develop', text: count === null ? 'GitHub has newer commits' : `${count} ${count === 1 ? 'commit' : 'commits'} behind${of && ` ${of}`}`, pulling: false, why: null, at: null, ...o });

(async () => {
  try {
    // ---- the words, as they are read ----
    const words = (branch, of, count) => behindText({ branch, of }, count);
    assert.deepStrictEqual([words('develop', 'develop', 1), words('develop', 'develop', 117), words('feat/b', 'develop', 3), words('feat/b', 'develop', null)],
      ['1 commit behind', '117 commits behind', '3 commits behind develop', 'GitHub has newer commits']);

    // ---- the count ----
    // GitHub has three commits this copy has never heard of: GitHub says so and counts them, and nothing is fetched
    {
      const w = world();
      assert.strictEqual(w.last(), null, 'nothing known before a look');
      const was = head(w.copy);
      w.push('two'); w.push('three'); const tip = w.push('four');
      await w.look();
      assert.deepStrictEqual(w.last(), shows({ count: 3 }));
      assert.deepStrictEqual(w.asked, [['tip', 'acme/widgets', 'develop', was], ['ahead', 'acme/widgets', was, tip]], "asked of origin's own repo, with what is here");
      assert.strictEqual(w.as, 'lee', 'as the account the row is listed under');
      assert.ok(!w.ran.some((r) => r.args[0] === 'fetch'));
      assert.ok(w.ran.length && w.ran.every((r) => r.hereOnly && !r.asks), 'git told not to get a commit it lacks, nor to ask');
      assert.deepStrictEqual(w.told, [w.copy], 'told once');
    }
    // nothing newer there: no arrow, no count asked, of GitHub or git, and no one told
    {
      const w = world(), look = w.look();
      assert.strictEqual(w.last(), null, 'nor during the first look');
      await look;
      assert.deepStrictEqual([w.last(), w.asked.length, w.gitRan('rev-list'), w.told], [null, 1, [], []]);
    }
    // fetched and not merged yet: counted here, whatever becomes of asking GitHub
    {
      const w = world();
      w.push('two'); const tip = w.push('three');
      git(w.copy, 'fetch', '-q', w.bare, '+refs/heads/*:refs/remotes/origin/*');
      w.fail = new GitHubError('other', 0, 'Could not reach GitHub');
      await w.look();
      assert.deepStrictEqual([w.last(), w.asked], [shows({ count: 2 }), [['tip', 'acme/widgets', 'develop', tip]]]);
    }
    // pushed by its address, which leaves origin/develop where it was: GitHub's newest is here already, so nothing to get
    {
      const w = world();
      const mine = commit(w.copy, 'mine');
      git(w.copy, 'push', '-q', w.bare, 'HEAD:develop');
      assert.notStrictEqual(git(w.copy, 'rev-parse', 'origin/develop'), mine);
      await w.look();
      assert.deepStrictEqual([w.last(), w.asked.length], [null, 1]);
      // and one more of lee's on top is one commit, counted from this commit GitHub knows
      git(w.lee, 'pull', '-q', 'origin', 'develop'); w.push('lee again');
      w.t += 11 * MIN; await w.look();
      assert.deepStrictEqual(w.last(), shows({ count: 1 }));
    }
    // a commit of its own GitHub has never seen: counted from the last one both have, and what is fetched but not merged
    {
      const w = world();
      w.push('two');
      git(w.copy, 'fetch', '-q', w.bare, '+refs/heads/*:refs/remotes/origin/*');
      const mine = commit(w.copy, 'mine'), base = git(w.copy, 'rev-parse', 'origin/develop');
      w.push('three'); const tip = w.push('four');
      await w.look();
      assert.deepStrictEqual(w.last(), shows({ count: 3 }), 'two there, one here');
      assert.deepStrictEqual(w.asked.slice(1), [['ahead', 'acme/widgets', mine, tip], ['ahead', 'acme/widgets', base, tip]]);
    }
    // GitHub has a newer one, and the count can't be had: the arrow, with no number, until GitHub's next turn asks for it
    // again. So it is when GitHub knows neither commit it is counted from, the branch having been made anew there
    {
      const w = world();
      w.push('two');
      w.before = (what) => { if (what[0] === 'ahead') w.fail = new GitHubError('other', 500, 'boom'); };
      await w.look();
      assert.deepStrictEqual(w.last(), shows({ count: null }));
      w.before = null; w.fail = null;
      await w.look();
      assert.deepStrictEqual([w.last(), w.asked.length], [shows({ count: null }), 2], 'not before it is time');
      w.t += 10 * MIN; await w.look();
      assert.deepStrictEqual(w.last(), shows({ count: 1 }));
    }
    {
      const w = world(), anew = path.join(w.dir, 'anew');
      fs.rmSync(w.bare, { recursive: true });
      git(w.dir, 'init', '-q', '--bare', '-b', 'develop', w.bare); git(w.dir, 'clone', '-q', w.bare, anew);
      commit(anew, 'one, again'); git(anew, 'push', '-q', 'origin', 'HEAD:develop');
      await w.look();
      assert.deepStrictEqual([w.last(), w.asked.map(([what]) => what)], [shows({ count: null }), ['tip', 'ahead', 'ahead']]);
    }
    // the branch gone from GitHub, as one is once merged: nothing to get, though what was fetched is ahead of this copy
    {
      const w = world();
      w.push('two');
      git(w.copy, 'fetch', '-q', w.bare, '+refs/heads/*:refs/remotes/origin/*');
      git(w.bare, 'update-ref', '-d', 'refs/heads/develop');
      await w.look();
      assert.strictEqual(w.last(), null);
    }

    // ---- which branch of GitHub's ----
    // its own name's on origin, with no upstream set (pushed without -u), and with one that is another branch of origin's
    {
      const w = world();
      git(w.copy, 'switch', '-q', '-c', 'feat/a', '--track', 'origin/develop');
      git(w.copy, 'push', '-q', w.bare, 'HEAD:refs/heads/feat/a');
      git(w.copy, 'fetch', '-q', w.bare, '+refs/heads/*:refs/remotes/origin/*');
      w.push('on develop'); w.push('on feat/a', {}, 'feat/a');
      await w.look();
      assert.deepStrictEqual(w.asked[0].slice(1, 3), ['acme/widgets', 'feat/a'], 'not develop, its upstream');
      assert.deepStrictEqual(w.last(), shows({ branch: 'feat/a', count: 2 }));
      git(w.copy, 'branch', '--unset-upstream');
      w.store.refresh(); await w.look();
      assert.deepStrictEqual(w.last(), shows({ branch: 'feat/a', count: 2 }));
    }
    // cut from origin/develop and not on GitHub: develop's, until it has a commit of its own
    {
      const w = world();
      git(w.copy, 'switch', '-q', '-c', 'feat/b', '--track', 'origin/develop');
      w.push('two');
      await w.look();
      assert.deepStrictEqual(w.last(), shows({ branch: 'feat/b', of: 'develop', count: 1 }));
      commit(w.copy, 'mine');
      await w.store.recount(w.copy);
      assert.deepStrictEqual([w.last(), w.told.length], [null, 2], 'a branch being worked on is not told of every commit on develop: its arrow goes');
      const n = w.asked.length;
      w.t += 11 * MIN; await w.look();
      assert.strictEqual(w.asked.length, n, 'nor GitHub asked');
    }
    // cut the same way, then pushed as it is: it goes with its own name's from then on, and develop's newer one is not its
    {
      const w = world();
      git(w.copy, 'switch', '-q', '-c', 'feat/b', '--track', 'origin/develop');
      w.push('two');
      await w.look();
      assert.deepStrictEqual(w.last(), shows({ branch: 'feat/b', of: 'develop', count: 1 }));
      git(w.copy, 'push', '-q', w.bare, 'HEAD:refs/heads/feat/b'); git(w.copy, 'update-ref', 'refs/remotes/origin/feat/b', 'HEAD');
      await w.store.recount(w.copy);
      assert.deepStrictEqual([w.last(), w.asked.at(-1).slice(0, 3)], [null, ['tip', 'acme/widgets', 'feat/b']]);
    }
    // an upstream that is a branch here says nothing of GitHub: its own name's on origin
    {
      const w = world();
      git(w.copy, 'branch', '-q', 'other'); git(w.copy, 'branch', '-q', '--set-upstream-to=other');
      w.push('two');
      await w.look();
      assert.deepStrictEqual(w.last(), shows({ count: 1 }));
    }
    // none: an upstream on another remote, a branch GitHub was never seen to have (one whose name begins another's there,
    // or cut from a branch here), one made from a pull request and tracking that, or a fork's branch by its address, though
    // origin has one of the same name, a remote with no branch of it said, no branch, no commit yet though origin has some,
    // a history git can't read, no repo at all. Nothing is asked, and git not run again before it is time
    {
      const w = world(), names = ['theirs', 'patch-1', 'new'];
      w.push('two'); const deep = w.push('deep', {}, 'feat/c/deep'); for (const b of names) w.push('another of that name', {}, b);
      git(w.copy, 'fetch', '-q', w.bare, ...['feat/*', ...names].map((b) => `+refs/heads/${b}:refs/remotes/origin/${b}`));
      git(w.copy, 'remote', 'add', 'upstream', w.bare); git(w.copy, 'fetch', '-q', 'upstream');
      git(w.copy, 'branch', '-q', '--set-upstream-to=upstream/develop');
      await w.look();
      const ran = w.ran.length;
      await w.look();
      assert.deepStrictEqual([w.last(), w.asked, w.ran.length], [null, [], ran]);
      git(w.copy, 'config', '--add', 'remote.origin.fetch', '+refs/pull/*/head:refs/remotes/origin/pr/*'); git(w.copy, 'update-ref', 'refs/remotes/origin/pr/7', deep);
      const tracks = (name, remote, ref) => { git(w.copy, 'branch', '-q', '--no-track', name); git(w.copy, 'config', `branch.${name}.remote`, remote); git(w.copy, 'config', `branch.${name}.merge`, ref); };
      tracks('theirs', 'origin', 'refs/pull/7/head'); tracks('patch-1', 'https://github.com/lee/widgets.git', 'refs/heads/patch-1');
      git(w.copy, 'branch', '-q', '--no-track', 'half'); git(w.copy, 'config', 'branch.half.remote', 'origin');
      for (const at of ['-c feat/c --no-track', '-c mine --track develop', 'theirs', 'patch-1', 'half', '--detach', '--orphan new']) {
        git(w.copy, 'switch', '-q', ...at.split(' ')); w.store.refresh(); w.ran.length = 0; await w.look();
        assert.deepStrictEqual([w.last(), w.asked, w.gitRan('rev-list'), w.gitRan('for-each-ref').length], [null, [], [], ['theirs', 'patch-1', '--detach'].includes(at) ? 0 : 1], at);
      }
      git(w.copy, 'switch', '-q', '-c', 'deeper', '--track', 'origin/feat/c/deep'); git(w.copy, 'reset', '-q', '--hard', 'HEAD~1');
      w.runs = async (cmd, args, opts) => (args.includes('rev-list') ? { code: 128, stdout: '', stderr: 'fatal: bad object\n' } : runProcess(cmd, args, opts));
      w.store.refresh(); await w.look();
      assert.deepStrictEqual([w.last(), w.asked], [null, []], 'a history git cannot read');
      await w.store.look(path.join(w.dir, 'nowhere'), 'lee');
      assert.deepStrictEqual([w.store.last(path.join(w.dir, 'nowhere')), w.asked, w.logged], [null, [], []]);
    }
    // ---- when GitHub is asked ----
    // at most every ten minutes for a copy, with the newest one it named; ⟳ makes it time at once
    {
      const w = world();
      const was = head(w.copy);
      await w.look();
      const ran = w.ran.length;
      await w.look();
      w.t += 10 * MIN - 1; await w.look();
      assert.deepStrictEqual([w.asked.length, w.ran.length], [1, ran], 'nor git, for one with nothing to get');
      const two = w.push('two');
      w.t += 1; await w.look();
      assert.deepStrictEqual(w.last(), shows({ count: 1 }));
      const three = w.push('three');
      w.store.refresh(); await w.look();
      assert.deepStrictEqual(w.last(), shows({ count: 2 }));
      assert.deepStrictEqual(w.asked.map((a) => a.slice(2)), [['develop', was], ['develop', was], [was, two], ['develop', two], [was, three]]);
      // nothing newer than what it named: the count kept, not asked for again
      w.store.refresh(); await w.look();
      assert.deepStrictEqual([w.last(), w.asked.length], [shows({ count: 2 }), 6]);
    }
    // read again here (after git ran in it): a pull in a terminal takes the arrow away, a fetch there counts what it
    // brought, and neither asks GitHub; nor does a copy that was never looked at get read
    {
      const w = world();
      w.push('two'); w.push('three');
      await w.store.recount(w.copy);
      assert.deepStrictEqual([w.ran.length, w.last()], [0, null]);
      await w.look();
      const n = w.asked.length;
      git(w.copy, 'fetch', '-q', w.bare, '+refs/heads/*:refs/remotes/origin/*');
      await w.store.recount(w.copy);
      assert.deepStrictEqual([w.last(), w.told.length], [shows({ count: 2 }), 1], 'the same: not told again');
      git(w.copy, 'merge', '-q', '--ff-only', 'origin/develop');
      await w.store.recount(w.copy);
      assert.deepStrictEqual([w.last(), w.told.length, w.asked.length], [null, 2, n]);
    }
    // so does a look at one with an arrow, whether or not it is time to ask GitHub
    {
      const w = world();
      w.push('two'); await w.look();
      git(w.copy, 'pull', '-q', '--ff-only', w.bare, 'develop');
      const n = w.asked.length;
      await w.look();
      assert.deepStrictEqual([w.last(), w.asked.length], [null, n]);
    }
    // a fetch in a terminal brought more than GitHub had named: those count too
    {
      const w = world();
      w.push('two'); await w.look();
      w.push('three');
      git(w.copy, 'fetch', '-q', w.bare, '+refs/heads/*:refs/remotes/origin/*');
      await w.store.recount(w.copy);
      assert.deepStrictEqual(w.last(), shows({ count: 2 }));
    }
    // a switch in a terminal is another branch: asked about at once, and what was known of the other one is dropped
    {
      const w = world();
      w.push('two'); await w.look();
      git(w.copy, 'switch', '-q', '-c', 'main'); git(w.copy, 'push', '-q', w.bare, 'HEAD:main');
      git(w.copy, 'fetch', '-q', w.bare, '+refs/heads/main:refs/remotes/origin/main');
      w.before = () => assert.strictEqual(w.last(), null, "develop's count is not shown for main");
      await w.store.recount(w.copy);
      assert.deepStrictEqual([w.last(), w.asked.at(-1).slice(0, 3)], [null, ['tip', 'acme/widgets', 'main']]);
    }
    // a commit made here while GitHub's newest is not: only GitHub can count to it, so it is asked, early or not; and till
    // it answers, or while its limit is waited out, the count is the one known
    {
      const w = world();
      w.push('two'); await w.look();
      commit(w.copy, 'mine');
      const n = w.asked.length;
      await w.store.recount(w.copy);
      assert.deepStrictEqual([w.last(), w.asked.length > n, w.told.length], [shows({ count: 1 }), true, 1]);
      w.fail = new GitHubError('rate', 403, 'used up', { retryAt: new Date(w.t + 25 * MIN) });
      commit(w.copy, 'mine too'); await w.store.recount(w.copy);
      const limited = w.asked.length;
      commit(w.copy, 'and mine'); await w.store.recount(w.copy);
      assert.deepStrictEqual([w.last(), w.asked.length, w.told.length], [shows({ count: 1 }), limited, 1]);
    }
    // GitHub not reached: what was known stays, no one is told, and it is asked again a minute later, not before; any
    // other failure waits its ten minutes
    for (const [status, wait] of [[0, MIN], [500, 10 * MIN]]) {
      const w = world();
      w.push('two'); await w.look();
      w.fail = new GitHubError('other', status, 'no');
      w.t += 10 * MIN; await w.look();
      const n = w.asked.length;
      assert.deepStrictEqual([w.last(), w.told.length], [shows({ count: 1 }), 1]);
      w.fail = null; w.push('three');
      w.t += wait - 1; await w.look();
      assert.strictEqual(w.asked.length, n, `${status}: not yet`);
      w.t += 1; await w.look();
      assert.deepStrictEqual(w.last(), shows({ count: 2 }), String(status));
      assert.deepStrictEqual(w.forgot, []);
    }
    // a token GitHub refuses is forgotten, so the next one is read afresh
    {
      const w = world();
      w.fail = new GitHubError('auth', 401, 'Bad credentials');
      await w.look();
      assert.deepStrictEqual([w.forgot, w.last(), w.logged], [['lee'], null, []]);
    }
    // a bug of ours is no answer of GitHub's: it is logged, whichever question it is in, and what was known stays
    {
      const w = world();
      w.push('two'); await w.look();
      w.push('three');
      for (const question of ['tip', 'ahead']) {
        w.before = (what) => { w.fail = what[0] === question ? new TypeError('ours') : null; };
        w.store.refresh(); await w.look();
        assert.deepStrictEqual([w.last(), w.logged.length, /ours/.test(w.logged.at(-1))], [shows({ count: 1 }), question === 'tip' ? 1 : 2, true], question);
      }
    }
    // the hour's calls used up: nothing is asked as that account, of any copy, until GitHub says it may be; with no time
    // given, ten minutes; another account still is; ⟳ tries again
    {
      const w = world(), other = path.join(w.dir, 'other'), third = path.join(w.dir, 'third');
      for (const d of [other, third]) { git(w.dir, 'clone', '-q', w.bare, d); git(d, 'remote', 'set-url', 'origin', SSH); }
      w.fail = new GitHubError('rate', 403, 'used up', { retryAt: new Date(w.t + 25 * MIN) });
      await w.look();
      w.fail = null; w.push('two');
      w.t += 24 * MIN;
      const ran = w.ran.length;
      await w.look(); await w.store.look(other, 'lee');
      assert.deepStrictEqual([w.asked.length, w.ran.length], [1, ran], 'nor git run, for one with nothing to get');
      await w.store.look(third, 'kim');
      assert.deepStrictEqual([w.asked.length, w.store.last(third)], [3, shows({ count: 1 })]);
      w.t += MIN; await w.look(); await w.store.look(other, 'lee');
      assert.deepStrictEqual([w.last(), w.store.last(other)], [shows({ count: 1 }), shows({ count: 1 })]);
      w.fail = new GitHubError('rate', 429, 'too much at once');
      w.t += 10 * MIN; await w.look();
      const n = w.asked.length;
      await w.store.look(other, 'lee');
      w.t += 10 * MIN - 1; await w.look(); await w.store.look(other, 'lee');
      assert.strictEqual(w.asked.length, n);
      w.t += 1; await w.look();
      assert.strictEqual(w.asked.length, n + 1);
      w.store.refresh(); await w.look();
      assert.strictEqual(w.asked.length, n + 2);
    }
    // the same when it is the count that is refused
    {
      const w = world(), other = path.join(w.dir, 'other');
      git(w.dir, 'clone', '-q', w.bare, other); git(other, 'remote', 'set-url', 'origin', SSH);
      w.push('two');
      w.before = (what) => { if (what[0] === 'ahead') w.fail = new GitHubError('rate', 403, 'used up', { retryAt: new Date(w.t + 25 * MIN) }); };
      await w.look();
      const n = w.asked.length;
      w.fail = null; await w.store.look(other, 'lee');
      assert.deepStrictEqual([w.last(), w.asked.length], [shows({ count: null }), n]);
    }
    // with no account to ask as, and where origin is not on GitHub: what is here, and no more
    {
      const w = world();
      w.push('two');
      git(w.copy, 'fetch', '-q', w.bare, '+refs/heads/*:refs/remotes/origin/*');
      await w.store.look(w.copy, null);
      assert.deepStrictEqual([w.last(), w.asked], [shows({ count: 1 }), []]);
      git(w.copy, 'remote', 'set-url', 'origin', w.bare);
      w.store.refresh(); await w.look();
      assert.deepStrictEqual([w.last(), w.asked, w.logged], [shows({ count: 1 }), [], []]);
    }
    // origin with two addresses, the second to push to a mirror as well: git fetches from the first, so that one is asked,
    // and pulled from
    {
      const w = world();
      git(w.copy, 'remote', 'set-url', '--add', 'origin', 'https://gitlab.example/acme/mirror.git');
      const tip = w.push('two'); await w.look();
      assert.deepStrictEqual([w.last(), w.asked[0][1]], [shows({ count: 1 }), 'acme/widgets']);
      await w.store.pull(w.copy, { login: 'lee', at: 'row' });
      assert.deepStrictEqual([head(w.copy), w.last()], [tip, null]);
    }
    // a repo's tab with no account of its own: the one the copy is listed under stands, for GitHub and for the pull
    {
      const w = world();
      await w.look();
      const tip = w.push('two');
      w.store.refresh(); await w.store.look(w.copy, null);
      assert.deepStrictEqual(w.last(), shows({ count: 1 }));
      await w.store.pull(w.copy, { login: null, at: 'tab' });
      assert.deepStrictEqual([head(w.copy), w.gitRan('fetch').map((r) => r.signedIn), w.last()], [tip, [true], null]);
    }
    // four copies looked at together, the rest after them, and one that fails holds up none
    {
      const w = world(), copies = Array.from({ length: 6 }, (_, i) => path.join(w.dir, 'c' + i));
      for (const d of copies) { git(w.dir, 'clone', '-q', w.bare, d); git(d, 'remote', 'set-url', 'origin', HTTPS); }
      let go; const wait = new Promise((r) => { go = r; });
      w.before = () => wait;
      const all = Promise.all(copies.map((d) => w.store.look(d, 'lee')));
      await until(() => w.asked.length === 4, 'four asked');
      await new Promise((r) => setTimeout(r, 100));
      assert.strictEqual(w.asked.length, 4);
      w.fail = new GitHubError('other', 500, 'boom'); go();
      await all;
      assert.strictEqual(w.asked.length, 6);
    }
    // git ran in it while it was being looked at: read once more after, never beside, whatever was read before
    {
      const w = world();
      w.push('two');
      let go; const wait = new Promise((r) => { go = r; });
      w.before = (what) => (what[0] === 'ahead' ? wait : null);
      const look = w.look();
      await until(() => w.asked.length === 2, 'the count asked');
      git(w.copy, 'fetch', '-q', w.bare, '+refs/heads/*:refs/remotes/origin/*'); git(w.copy, 'merge', '-q', '--ff-only', 'origin/develop');
      const ran = w.ran.length, again = w.store.recount(w.copy);
      await new Promise((r) => setTimeout(r, 50));
      assert.strictEqual(w.ran.length, ran, 'it waits its turn');
      go(); await Promise.all([look, again]);
      assert.strictEqual(w.last(), null);
    }
    // the part stopped while GitHub is asked: its answer goes nowhere, and nothing more is asked
    {
      const w = world();
      w.push('two');
      let go; const wait = new Promise((r) => { go = r; });
      w.before = () => wait;
      const look = w.look();
      await until(() => w.asked.length === 1, 'GitHub asked');
      w.store.dispose(); go(); await look;
      const ran = w.ran.length;
      w.store.refresh(); await w.look();
      assert.deepStrictEqual([w.last(), w.told, w.logged, w.asked.length, w.ran.length], [null, [], [], 1, ran], 'nor git run, though it is time');
    }
    // a listener that throws is logged, and the others still hear; one taken away hears no more
    {
      const w = world(), heard = [];
      const bad = w.store.onChange(() => { throw new Error('ours'); });
      w.store.onChange((d) => heard.push(d));
      w.push('two'); await w.look();
      assert.deepStrictEqual([heard, w.logged.length, /ours/.test(w.logged[0])], [[w.copy], 1, true]);
      bad.dispose();
      w.push('three'); w.store.refresh(); await w.look();
      assert.deepStrictEqual([heard.length, w.logged.length], [2, 1]);
    }
    // ---- the pull ----
    const DEVELOP = ['-c', 'remote.origin.fetch=+refs/heads/develop:refs/remotes/origin/develop'];
    const NO_HOOKS = ['-c', 'core.hooksPath=/dev/null', '-c', 'core.fsmonitor=false', '-c', 'maintenance.auto=false'];
    const FETCH = [...NO_HOOKS, ...DEVELOP, 'fetch', '--no-recurse-submodules', 'origin'];
    const why = (text, items, last, more = 0) => ({ text, items, more, last });
    // it fetches as the row's account over HTTPS, whatever address origin has, and moves the branch forward; the repo's
    // hooks, those of a fetch and those of a merge, never see the token; and GitHub is asked once more, which finds nothing
    // newer
    {
      const w = world(), seen = path.join(w.dir, 'seen');
      write(w.copy, { 'mine.txt': 'mine\n' });
      for (const h of ['reference-transaction', 'post-merge']) fs.writeFileSync(path.join(w.copy, '.git/hooks', h), `#!/bin/sh\necho ${h} >> '${seen}'\nenv >> '${seen}'\n`, { mode: 0o755 });
      w.push('two', { 'a.txt': 'two\n' }); const tip = w.push('three', { 'new.txt': 'new\n' });
      await w.look();
      const n = w.asked.length;
      w.ran.length = 0;
      const pull = w.store.pull(w.copy, { login: 'lee', at: 'row' });
      assert.deepStrictEqual(w.last(), shows({ count: 2, pulling: true, at: 'row' }), 'at once');
      await pull;
      assert.deepStrictEqual([head(w.copy), read(w.copy, 'a.txt'), read(w.copy, 'new.txt'), read(w.copy, 'mine.txt')], [tip, 'two\n', 'new\n', 'mine\n']);
      assert.strictEqual(git(w.copy, 'symbolic-ref', '--short', 'HEAD'), 'develop');
      assert.deepStrictEqual([w.last(), w.pulled], [null, [w.copy]]);
      assert.deepStrictEqual(w.told.length, 3, 'behind, pulling, nothing to get');
      assert.deepStrictEqual(w.gitRan('fetch'), [{ args: FETCH, signedIn: true, secret: true, to: [[`url.${HTTPS}.insteadOf`, SSH]], language: 'en', asks: false, hereOnly: false }]);
      assert.deepStrictEqual(w.gitRan('merge'), [{ args: ['merge', '--ff-only', '--no-stat', '--no-overwrite-ignore', tip], signedIn: false, secret: false, to: [], language: 'en', asks: false, hereOnly: false }]);
      assert.strictEqual(git(w.copy, 'reflog', '-1', '--format=%gs'), 'pull: Fast-forward', "as git's own pull is noted");
      assert.deepStrictEqual(w.ran.filter((r) => r.secret).length, 1, 'the token goes to the fetch only');
      const said = read(w.dir, 'seen');
      assert.deepStrictEqual([/^reference-transaction$/m.test(said), /^post-merge$/m.test(said), said.includes(TOKEN), said.includes(B64)], [true, true, false, false]);
      assert.deepStrictEqual(w.asked.slice(n), [['tip', 'acme/widgets', 'develop', tip]]);
      assert.deepStrictEqual(w.logged, []);
    }
    // a copy whose address has the user's own name for GitHub, from their ssh config: counted and pulled like any other
    {
      const w = world(), url = 'git@github.com-work:acme/widgets.git', was = process.env.HOME;
      write(w.dir, { 'home/.ssh/config': 'Host github.com-work\n  HostName github.com\n' });
      git(w.copy, 'remote', 'set-url', 'origin', url);
      const tip = w.push('two');
      process.env.HOME = path.join(w.dir, 'home');
      try {
        await w.look();
        assert.deepStrictEqual(w.last(), shows({ count: 1 }));
        await w.store.pull(w.copy, { login: 'lee', at: 'row' });
      } finally { if (was === undefined) delete process.env.HOME; else process.env.HOME = was; }
      assert.strictEqual(head(w.copy), tip);
      assert.deepStrictEqual(w.gitRan('fetch').map((r) => [r.signedIn, r.to]), [[true, [[`url.${HTTPS}.insteadOf`, url]]]]);
      assert.deepStrictEqual(w.logged, []);
    }
    // everything GitHub has by then comes, not only what was counted; and a branch cut from develop moves to develop's
    {
      const w = world();
      git(w.copy, 'switch', '-q', '-c', 'feat/b', '--track', 'origin/develop');
      w.push('two'); await w.look();
      const tip = w.push('three');
      await w.store.pull(w.copy, { login: 'lee', at: 'row' });
      assert.deepStrictEqual([head(w.copy), git(w.copy, 'symbolic-ref', '--short', 'HEAD'), w.last()], [tip, 'feat/b', null]);
    }
    // commits of its own: named, the newest three, and how many more; HEAD and every file as they were, the arrow still there
    for (const own of [1, 2, 5]) {
      const w = world();
      const mine = Array.from({ length: own }, (_, i) => commit(w.copy, `mine ${i + 1}`, { ['m' + i]: 'x' }));
      w.push('two'); await w.look();
      await w.store.pull(w.copy, { login: 'lee', at: 'row' });
      const items = mine.map((sha, i) => `${git(w.copy, 'rev-parse', '--short', sha)} mine ${i + 1}`).reverse().slice(0, 3);
      assert.deepStrictEqual(w.last(), shows({ count: 1, at: 'row', why: why(`Not pulled: develop has ${own} ${own === 1 ? 'commit' : 'commits'} of its own, so it can't just move forward.`,
        items, 'Nothing here was changed. Merge or rebase it in a terminal.', Math.max(0, own - 3)) }));
      assert.deepStrictEqual([head(w.copy), w.gitRan('merge'), w.pulled], [mine.at(-1), [], []]);
    }
    // the same when they are signed, and the user's log shows signatures: the commits, and no line about a signature
    {
      const w = world(), key = path.join(w.dir, 'key');
      childProcess.execFileSync('ssh-keygen', ['-q', '-t', 'ed25519', '-N', '', '-f', key]);
      for (const [k, v] of [['gpg.format', 'ssh'], ['user.signingKey', key], ['commit.gpgSign', 'true'], ['log.showSignature', 'true']]) git(w.copy, 'config', k, v);
      const mine = commit(w.copy, 'mine');
      assert.notStrictEqual(git(w.copy, 'log', '--format=%h'), git(w.copy, '-c', 'log.showSignature=false', 'log', '--format=%h'), 'a log would say it');
      w.push('two'); await w.look();
      await w.store.pull(w.copy, { login: 'lee', at: 'row' });
      assert.deepStrictEqual(w.last().why.items, [`${git(w.copy, 'rev-parse', '--short', mine)} mine`]);
    }
    // whatever the user has set merges to do, here or for the branch, it moves the branch forward or does nothing: no stash
    // applied with conflicts, no changes staged and the branch where it was, no merge commit that drops GitHub's
    for (const [name, value] of [['branch.develop.mergeOptions', '--autostash'], ['branch.develop.mergeOptions', '--squash'], ['branch.develop.mergeOptions', '-s ours'], ['pull.twohead', 'ours'], ['merge.ff', 'false']]) {
      const w = world();
      const tip = w.push('two', { 'a.txt': 'two\n' }), at = head(w.copy), pull = () => w.store.pull(w.copy, { login: 'lee', at: 'row' });
      git(w.copy, 'config', name, value);
      write(w.copy, { 'a.txt': 'mine\n' }); await w.look();
      await pull();
      assert.deepStrictEqual([head(w.copy), read(w.copy, 'a.txt'), git(w.copy, 'stash', 'list'), w.last().why && w.last().why.items], [at, 'mine\n', '', ['a.txt']], `${name} ${value}`);
      git(w.copy, 'checkout', '-q', '--', 'a.txt');
      await pull();
      assert.deepStrictEqual([head(w.copy), git(w.copy, 'status', '--short'), w.last()], [tip, '', null], `${name} ${value}`);
    }
    // files in the way, staged and not, named once each; another one changed is not named; the user's own autostash is
    // not used, nor their setting against fast-forwards
    {
      const w = world();
      commit(w.lee, 'more', { 'c.txt': 'one\n' });
      w.push('two', { 'a.txt': 'two\n', 'b.txt': 'two\n' });
      git(w.copy, 'config', 'merge.autoStash', 'true'); git(w.copy, 'config', 'merge.ff', 'false');
      const was = commit(w.copy, 'base'); git(w.copy, 'push', '-q', w.bare, 'HEAD:refs/heads/spare'); git(w.copy, 'reset', '-q', '--hard', 'HEAD~1');
      assert.notStrictEqual(head(w.copy), was);
      write(w.copy, { 'a.txt': 'staged\n', 'b.txt': 'changed\n' }); git(w.copy, 'add', 'a.txt');
      await w.look();
      const at = head(w.copy);
      await w.store.pull(w.copy, { login: 'lee', at: 'row' });
      const b = w.last();
      assert.deepStrictEqual({ ...b, why: { ...b.why, items: [...b.why.items].sort() } }, shows({ count: 2, at: 'row',
        why: why('Not pulled: 2 files you changed would be overwritten.', ['a.txt', 'b.txt'], 'Nothing here was changed. Stash or undo your changes to them, then pull again.') }));
      assert.deepStrictEqual([head(w.copy), read(w.copy, 'a.txt'), read(w.copy, 'b.txt'), tries(w.copy, 'stash', 'list'), w.pulled], [at, 'staged\n', 'changed\n', '', []]);
      // out of the way, it goes through, and leaves no merge commit
      git(w.copy, 'reset', '-q', '--hard');
      await w.store.pull(w.copy, { login: 'lee', at: 'row' });
      assert.deepStrictEqual([w.last(), head(w.copy)], [null, git(w.bare, 'rev-parse', 'develop')]);
    }
    // files git doesn't track are kept, an ignored one too, which git itself would overwrite without a word
    {
      const w = world();
      commit(w.lee, 'ignore', { '.gitignore': '*.key\n' }); git(w.lee, 'push', '-q', 'origin', 'HEAD:develop');
      git(w.copy, 'pull', '-q', '--ff-only', w.bare, 'develop');
      write(w.lee, { 'local.key': 'theirs\n' }); git(w.lee, 'add', '-f', 'local.key');
      w.push('two', { 'deep/né w.txt': 'theirs\n' });
      write(w.copy, { 'local.key': 'mine\n' });
      await w.look();
      await w.store.pull(w.copy, { login: 'lee', at: 'row' });
      assert.deepStrictEqual(w.last().why, why("Not pulled: 1 file git doesn't track would be overwritten.", ['local.key'], 'Nothing here was changed. Move or delete it, then pull again.'));
      assert.strictEqual(read(w.copy, 'local.key'), 'mine\n');
      // both kinds together, and more of them than are named
      write(w.copy, { 'deep/né w.txt': 'mine\n', 'a.txt': 'mine\n' });
      w.push('three', { 'a.txt': 'three\n', ...Object.fromEntries([1, 2, 3, 4].map((i) => [`n${i}`, 'x'])) });
      write(w.copy, Object.fromEntries([1, 2, 3, 4].map((i) => [`n${i}`, 'mine'])));
      await w.store.pull(w.copy, { login: 'lee', at: 'row' });
      const b = w.last().why;
      assert.deepStrictEqual([b.text, b.items.length, b.items[0], b.more, b.last], ["Not pulled: 1 file you changed and 6 git doesn't track would be overwritten.", 5, 'a.txt', 2,
        'Nothing here was changed. Stash or undo your changes, move or delete the others, then pull again.']);
      assert.deepStrictEqual([read(w.copy, 'deep/né w.txt'), read(w.copy, 'a.txt')], ['mine\n', 'mine\n']);
    }
    // anything else git says no for, in its own words, without its hints: here of a folder that is a file on GitHub now,
    // with one in it that git doesn't track
    {
      const w = world();
      w.push('two', { 'deep/x': 'x\n' }); git(w.copy, 'pull', '-q', '--ff-only', w.bare, 'develop');
      git(w.lee, 'rm', '-q', '-r', 'deep'); w.push('three', { deep: 'a file\n' });
      write(w.copy, { 'deep/mine': 'mine\n' }); await w.look();
      await w.store.pull(w.copy, { login: 'lee', at: 'row' });
      assert.deepStrictEqual(w.last().why, why('Not pulled. Git says:', ['error: Updating the following directories would lose untracked files in them:', 'deep', 'Aborting'], 'Nothing here was changed.'));
      assert.strictEqual(read(w.copy, 'deep/mine'), 'mine\n');
    }
    // that nothing was changed is looked up, not supposed: none of what the user had changed is the merge's, though the
    // update has the same files, staged or ignored ones too, nor is a submodule that was on another commit already. Here a
    // merge of the user's own is not over yet, so git ends before it looks at any file
    {
      const w = world();
      w.push('ignore', { '.gitignore': 'dist/\n' }); link(w, head(w.lee)); w.push('with a submodule'); git(w.copy, 'pull', '-q', '--ff-only', w.bare, 'develop');
      git(w.copy, 'init', '-q', 'sub'); commit(path.join(w.copy, 'sub'), 'elsewhere');
      git(w.lee, 'commit', '-q', '--allow-empty', '-m', 'more'); link(w, head(w.lee));
      w.push('two'); write(w.lee, { 'a.txt': 'two\n', 'b.txt': 'two\n', new: 'two\n', 'dist/app.js': 'two\n' }); git(w.lee, 'add', '-f', 'a.txt', 'b.txt', 'new', 'dist/app.js'); w.push('three'); await w.look();
      write(w.copy, { 'a.txt': 'mine\n', 'b.txt': 'mine\n', new: 'mine\n', 'dist/app.js': 'mine\n', '.git/MERGE_HEAD': head(w.copy) + '\n' }); git(w.copy, 'add', 'b.txt');
      assert.deepStrictEqual(git(w.copy, 'status', '--short').split('\n').map((l) => l.trim()), ['M a.txt', 'M  b.txt', 'M sub', '?? new']);
      w.runs = async (cmd, args, opts) => { if (args.includes('merge')) write(w.copy, { 'sub/built': 'x' }); return runProcess(cmd, args, opts); };   // nor what goes on in one
      await w.store.pull(w.copy, { login: 'lee', at: 'row' });
      const b = w.last().why;
      assert.deepStrictEqual([b.text, b.items[0], b.more, b.last], ['Not pulled. Git says:', 'fatal: You have not concluded your merge (MERGE_HEAD exists).', 0, 'Nothing here was changed.']);
      fs.rmSync(path.join(w.copy, '.git/MERGE_HEAD'));
      // the reason is what is said: no hints, no progress, and not each file that Git LFS downloads
      for (const [stderr, ...items] of [['hint: a\nerror: no\nhint: b\n\nfatal: never\n', 'error: no', 'fatal: never'],
        ['Updating files:  20% (1/5)   \rUpdating files:  40% (2/5)   \rerror: no room\nUpdating files:  40% (2/5), done.\nDownloading x.bin (12 MB)\nFiltering content: 100% (1/1), done.\nfatal: never\r\n', 'error: no room', 'fatal: never']]) {
        w.runs = async (cmd, args, opts) => (args.includes('merge') ? { code: 128, stdout: '', stderr } : runProcess(cmd, args, opts));
        await w.store.pull(w.copy, { login: 'lee', at: 'row' });
        assert.deepStrictEqual(w.last().why, why('Not pulled. Git says:', items, 'Nothing here was changed.'));
      }
      w.runs = async (cmd, args, opts) => (args.includes('merge') ? { code: 3, stdout: '', stderr: '' } : runProcess(cmd, args, opts));
      await w.store.pull(w.copy, { login: 'lee', at: 'row' });
      assert.deepStrictEqual(w.last().why, why('Not pulled. Git says:', ['git merge failed (exit 3)'], 'Nothing here was changed.'));
      for (const [lost, nth] of [['diff-index', 1], ['diff-index', 2], ['diff-tree', 1], ['diff-tree', 2]]) {   // when git can't say, neither does the box
        let n = 0;
        w.runs = async (cmd, args, opts) => (args.includes('merge') || (args.includes(lost) && ++n === nth) ? { code: 3, stdout: '', stderr: '' } : runProcess(cmd, args, opts));
        await w.store.pull(w.copy, { login: 'lee', at: 'row' });
        assert.deepStrictEqual(w.last().why, why('Not pulled. Git says:', ['git merge failed (exit 3)'], ''), `${lost} ${nth}`);
      }
      // both lists whole, though together they are longer than git lets one be
      const list = (what, name) => `error: ${what}:\n${Array.from({ length: 60 }, (_, i) => `\tsome-folder/another-folder/${name}-${10 + i}\n`).join('')}`;
      const long = list('Your local changes to the following files would be overwritten by merge', 'mine') + list('The following untracked working tree files would be overwritten by merge', 'new') + 'Aborting\n';
      assert.ok(long.length > 4096);
      w.runs = async (cmd, args, opts) => (args.includes('merge') ? { code: 1, stdout: '', stderr: long } : runProcess(cmd, args, opts));
      await w.store.pull(w.copy, { login: 'lee', at: 'row' });
      assert.strictEqual(w.last().why.text, "Not pulled: 60 files you changed and 60 git doesn't track would be overwritten.");
      // one file of each kind; and a line set in like a file's, but under other words, is none
      const both = 'error: Your local changes to the following files would be overwritten by merge:\n\ta.txt\nPlease commit your changes or stash them before you merge.\n\tnot a file\n'
        + 'error: The following untracked working tree files would be overwritten by merge:\n\tb.txt\nPlease move or remove them before you merge.\nAborting\n';
      w.runs = async (cmd, args, opts) => (args.includes('merge') ? { code: 1, stdout: '', stderr: both } : runProcess(cmd, args, opts));
      await w.store.pull(w.copy, { login: 'lee', at: 'row' });
      assert.deepStrictEqual(w.last().why, why("Not pulled: 1 file you changed and 1 git doesn't track would be overwritten.", ['a.txt', 'b.txt'],
        'Nothing here was changed. Stash or undo your changes, move or delete the other, then pull again.'));
    }
    // a merge takes the lock of git's index before it writes a file. While another git at work in the copy has it, this one
    // can't begin, so what changes here meanwhile is the other one's; so it is when the lock can't be made at all
    {
      const w = world();
      w.push('two', { 'a.txt': 'two\n' }); await w.look();
      write(w.copy, { '.git/index.lock': '' });
      let texts = 0;
      const pull = async (merge) => {
        w.runs = async (cmd, args, opts) => { if (!args.includes('merge')) return runProcess(cmd, args, opts); write(w.copy, { 'a.txt': `theirs ${++texts}\n` }); return merge(cmd, args, opts); };
        await w.store.pull(w.copy, { login: 'lee', at: 'row' });
        return w.last().why;
      };
      const b = await pull(runProcess);
      assert.match(b.items[0], /^(error|fatal): Unable to create '.*\/widgets\/\.git\/index\.lock': File exists\.$/);
      assert.deepStrictEqual(b, why('Not pulled. Git says:', [b.items[0]], 'Nothing here was changed. Another git is at work here: pull again once it is done. If none is, delete that file first.'));
      const says = async (line) => { const box = await pull(async () => ({ code: 1, stdout: '', stderr: line + '\n' })); return [box.items, box.last]; };
      const full = "error: Unable to create '/w/.git/index.lock': No space left on device", other = "fatal: Unable to create '/w/.git/packed-refs.lock': File exists.";
      assert.deepStrictEqual(await says(full), [[full], 'Nothing here was changed.']);
      assert.deepStrictEqual(await says(other), [[other], 'It stopped halfway, with 1 file here changed already: a.txt. Undo that in a terminal, then pull again.'], 'another lock says nothing of the files');
    }
    // git writes the files before it moves the branch, and can fail in between, here on a branch another program holds: the
    // ones it had changed by then are named, one the user had deleted and git made again included, and a renamed one twice,
    // as it is gone by one name and new by another; the user's own change is none of them. Once it can go on, a click does
    const halfway = (n, names) => `It stopped halfway, with ${n} ${n === 1 ? 'file' : 'files'} here changed already: ${names}. Undo that in a terminal, then pull again.`;
    const seven = Object.fromEntries([1, 2, 3, 4, 5, 6, 7].map((i) => ['n' + i, 'new\n']));
    for (const [news, said, gone, ...renamed] of [[{ 'a.txt': 'two\n' }, halfway(1, 'a.txt')], [{ 'a.txt': 'two\n', 'deep/né w.txt': 'new\n' }, halfway(2, 'a.txt, deep/né w.txt')],
      [{ 'a.txt': 'two\n', c: 'two\n' }, halfway(2, 'a.txt, c'), 'c'], [{}, halfway(2, 'a.txt, moved.txt'), '', 'a.txt', 'moved.txt'], [seven, halfway(7, 'n1, n2, n3, n4, n5 and 2 more')]]) {
      const w = world();
      w.push('one more', { c: 'one\n' }); git(w.copy, 'pull', '-q', '--ff-only', w.bare, 'develop');
      if (renamed.length) git(w.lee, 'mv', ...renamed);
      const at = head(w.copy), tip = w.push('two', news); await w.look();
      write(w.copy, { '.git/refs/heads/develop.lock': '', 'b.txt': 'mine\n' });
      if (gone) fs.rmSync(path.join(w.copy, gone));
      await w.store.pull(w.copy, { login: 'lee', at: 'row' });
      const b = w.last().why;
      assert.deepStrictEqual([b.text, b.last, head(w.copy), w.pulled], ['Not pulled. Git says:', said, at, []]);
      assert.match(b.items[0], /develop\.lock': File exists/);
      fs.rmSync(path.join(w.copy, '.git/refs/heads/develop.lock'));
      await w.store.pull(w.copy, { login: 'lee', at: 'row' });
      assert.deepStrictEqual([w.last(), head(w.copy), git(w.copy, 'status', '--short').trim()], [null, tip, 'M b.txt']);
    }
    // an update that only moves a submodule has by then changed what git holds of it
    {
      const w = world(), stuck = '.git/refs/heads/develop.lock';
      link(w, head(w.lee)); w.push('with a submodule'); git(w.copy, 'pull', '-q', '--ff-only', w.bare, 'develop');
      link(w, head(w.lee)); w.push('moved'); await w.look();
      write(w.copy, { [stuck]: '' });
      await w.store.pull(w.copy, { login: 'lee', at: 'row' });
      assert.deepStrictEqual([git(w.copy, 'status', '--short'), w.last().why.last], ['M  sub', halfway(1, 'sub')]);
    }
    // when it can't write one of them, those before it are here, though git's index doesn't say so: a changed one, each of
    // those in a new folder, and one that git ignores; the old one it was to replace is gone; and one another program
    // writes meanwhile is no work of git's
    {
      const w = world();
      w.push('one more', { '.gitattributes': '*.own filter=own\n', '.gitignore': 'dist/\n', 'it.own': 'o' }); git(w.copy, 'pull', '-q', '--ff-only', w.bare, 'develop');
      for (const [k, v] of [['smudge', 'false'], ['clean', 'cat'], ['required', 'true']]) git(w.copy, 'config', `filter.own.${k}`, v);
      write(w.lee, { 'dist/app.js': 'two\n' }); git(w.lee, 'add', '-f', 'dist/app.js');
      w.push('two', { 'a.txt': 'two\n', 'deep/new/a': 'two\n', 'deep/new/b': 'two\n', 'it.own': 'n' }); await w.look();
      w.runs = async (cmd, args, opts) => { if (args.includes('merge')) write(w.copy, { 'else.txt': 'x' }); return runProcess(cmd, args, opts); };
      await w.store.pull(w.copy, { login: 'lee', at: 'row' });
      assert.deepStrictEqual(git(w.copy, 'status', '--short').split('\n').map((l) => l.trim()), ['M a.txt', 'D it.own', '?? deep/', '?? else.txt']);
      assert.strictEqual(w.last().why.last, halfway(5, 'a.txt, deep/new/a, deep/new/b, dist/app.js, it.own'));
    }
    // git cuts what it says at 4096 bytes, and the files in the way with it: then there are at least so many
    {
      const w = world(), many = (text) => Object.fromEntries(Array.from({ length: 150 }, (_, i) => [`a-folder-of-many-files/number-${1000 + i}.txt`, text]));
      w.push('many', many('one\n')); git(w.copy, 'pull', '-q', '--ff-only', w.bare, 'develop');
      w.push('two', many('two\n')); await w.look();
      write(w.copy, many('mine\n'));
      await w.store.pull(w.copy, { login: 'lee', at: 'row' });
      const b = w.last().why, [, n] = /^Not pulled: at least (\d+) files you changed would be overwritten\.$/.exec(b.text) || [];
      assert.ok((n > 50 && n < 150) || b.text === 'Not pulled: 150 files you changed would be overwritten.', b.text);
      assert.deepStrictEqual([b.items.length, b.more], [5, (n || 150) - 5]);
    }
    // a branch the copy's settings leave out of a fetch, as when it was cloned for another one, is got all the same
    {
      const w = world(), tip = w.push('two');
      git(w.lee, 'push', '-q', 'origin', 'HEAD:main'); git(w.copy, 'config', 'remote.origin.fetch', '+refs/heads/main:refs/remotes/origin/main');
      await w.look(); assert.deepStrictEqual(w.last(), shows({ count: 1 }));
      await w.store.pull(w.copy, { login: 'lee', at: 'row' });
      assert.deepStrictEqual([w.last(), head(w.copy)], [null, tip]);
    }
    // a program a hook of the repo's leaves running holds nothing up: the pull is over when git is
    {
      const w = world(), on = path.join(w.dir, 'on');
      write(w.dir, { on: '' });
      fs.writeFileSync(path.join(w.copy, '.git/hooks/post-merge'), `#!/bin/sh\nwhile [ -e '${on}' ]; do sleep 0.05; done &\n`, { mode: 0o755 });
      w.push('two'); await w.look();
      let over = false; const pull = w.store.pull(w.copy, { login: 'lee', at: 'row' }).then(() => { over = true; });
      try { await until(() => over, 'the pull over'); } finally { fs.rmSync(on); }
      await pull;
      assert.strictEqual(w.last(), null);
    }
    // a bug of ours is logged and said, and leaves no row spinning
    {
      const w = world();
      w.push('two'); await w.look();
      w.runs = async (cmd, args, opts) => (args.includes('merge') ? null : runProcess(cmd, args, opts));
      await w.store.pull(w.copy, { login: 'lee', at: 'row' });
      assert.deepStrictEqual([w.last().pulling, /^Not pulled: ./.test(w.last().why.text), w.logged.length], [false, true, 1]);
      w.runs = null;
      await w.store.pull(w.copy, { login: 'lee', at: 'row' });
      assert.strictEqual(w.last(), null, 'and it can be clicked again');
      // the same in what is read once it is pulled
      w.push('three'); w.store.refresh(); await w.look();
      const told = w.told.length;
      let merged = false;
      w.runs = async (cmd, args, opts) => { if (merged) return null; merged = args.includes('merge'); return runProcess(cmd, args, opts); };
      await w.store.pull(w.copy, { login: 'lee', at: 'row' });
      assert.deepStrictEqual([w.last().pulling, w.logged.length, w.told.length - told], [false, 2, 2], 'told that it pulls, and that it no longer does');
      w.runs = null; await w.look();
      assert.strictEqual(w.last(), null);
    }
    // the fetch fails: git's words without the token; nothing is merged
    {
      const w = world();
      w.push('two'); await w.look();
      const at = head(w.copy);
      w.runs = async (cmd, args, opts) => (args.includes('fetch') ? { code: 128, stdout: '', stderr: `remote: ${TOKEN}\nfatal: ${B64} refused\n` } : runProcess(cmd, args, opts));
      await w.store.pull(w.copy, { login: 'lee', at: 'row' });
      assert.deepStrictEqual(w.last(), shows({ count: 1, at: 'row', why: why('Not pulled: the fetch failed.', ['remote: ***', 'fatal: *** refused'], 'Nothing here was changed.') }));
      assert.deepStrictEqual([head(w.copy), w.gitRan('merge'), w.pulled], [at, [], []]);
    }
    // a token GitHub refuses: with no other to try, git would ask for a password, and all it says is that it can't. So
    // whose sign-in it was is said, in the branch list too; without a token of ours, git's own words are
    for (const word of ['Username', 'Password']) {
      const w = world(), no = 'GitHub refused the sign-in of lee.', its = `fatal: could not read ${word} for 'https://github.com': terminal prompts disabled`;
      w.push('two'); await w.look();
      w.runs = async (cmd, args, opts) => (args.includes('fetch') ? { code: 128, stdout: '', stderr: its + '\n' } : runProcess(cmd, args, opts));
      const both = async () => { await w.store.pull(w.copy, { login: 'lee', at: 'row' }); return [w.last().why, await w.store.fetch(w.copy, 'lee')]; };
      assert.deepStrictEqual(await both(), [why('Not pulled: the fetch failed.', [no], 'Nothing here was changed.'), { ok: false, error: no }]);
      w.token = '';
      assert.deepStrictEqual(await both(), [why('Not pulled: the fetch failed.', [its], 'Nothing here was changed.'), { ok: false, error: its }]);
    }
    // with no token to be had, or origin not on GitHub, git goes by its own settings
    {
      const w = world();
      w.push('two'); await w.look();
      w.token = '';
      await w.store.pull(w.copy, { login: 'lee', at: 'row' });
      const plain = { args: [...DEVELOP, 'fetch', 'origin'], signedIn: false, secret: false, to: [], language: 'en', asks: false, hereOnly: false };
      assert.deepStrictEqual([w.gitRan('fetch'), w.last().why.text], [[plain], 'Not pulled: the fetch failed.']);
      w.token = TOKEN; w.ran.length = 0;
      git(w.copy, 'remote', 'set-url', 'origin', w.bare);
      await w.store.pull(w.copy, { login: 'lee', at: 'row' });
      assert.deepStrictEqual([w.gitRan('fetch'), w.last(), head(w.copy)], [[plain], null, git(w.bare, 'rev-parse', 'develop')]);
    }
    // the branch switched in a terminal while it fetched: neither branch is moved
    {
      const w = world();
      git(w.copy, 'branch', '-q', 'main'); git(w.copy, 'push', '-q', w.bare, 'main'); git(w.copy, 'fetch', '-q', w.bare, '+refs/heads/main:refs/remotes/origin/main');
      w.push('two'); w.push('on main', {}, 'main'); await w.look();
      const at = head(w.copy);
      w.runs = async (cmd, args, opts) => { const r = await runProcess(cmd, args, opts); if (args.includes('fetch')) git(w.copy, 'switch', '-q', 'main'); return r; };
      await w.store.pull(w.copy, { login: 'lee', at: 'row' });
      assert.deepStrictEqual([git(w.copy, 'rev-parse', 'develop'), git(w.copy, 'rev-parse', 'main'), w.gitRan('merge')], [at, at, []]);
      assert.deepStrictEqual(w.last(), shows({ branch: 'main', count: 2 }), "main's own arrow");
    }
    // so it is up to the last look at the branch, right before the merge: after each thing git is asked before that look; and
    // when the part stops there
    for (const then of [/^(-c .* )?fetch /, /promisor/, /^diff-tree /, /^diff-index /]) {
      for (const what of ['switched', 'stopped']) {
        const w = world(); git(w.copy, 'branch', '-q', 'release');
        w.push('two'); await w.look();
        const at = head(w.copy); let times = 0;
        const meanwhile = () => { times++; if (what === 'stopped') w.store.dispose(); else git(w.copy, 'switch', '-q', 'release'); };
        w.runs = async (cmd, args, opts) => { const r = await runProcess(cmd, args, opts); if (then.test(args.slice(2).join(' '))) meanwhile(); return r; };
        await w.store.pull(w.copy, { login: 'lee', at: 'row' });
        assert.deepStrictEqual([times > 0, git(w.copy, 'rev-parse', 'develop'), git(w.copy, 'rev-parse', 'release'), w.gitRan('merge')], [true, at, at, []], `${what} ${then}`);
      }
    }
    // GitHub's branch may have moved on here by then, when another program fetches too. The merge is to the commit of the last
    // look: one that comes after it is left for the next pull
    {
      const w = world(), all = ['-q', w.bare, '+refs/heads/*:refs/remotes/origin/*'];
      w.push('two'); await w.look();
      let two, three;
      w.runs = async (cmd, args, opts) => {
        if (args.includes('diff-index') && !two) { two = w.push('more', { 'a.txt': 'two\n' }); git(w.copy, 'fetch', ...all); }
        if (args.includes('merge')) { three = w.push('and more', { 'a.txt': 'three\n' }); git(w.copy, 'fetch', ...all); }
        return runProcess(cmd, args, opts);
      };
      await w.store.pull(w.copy, { login: 'lee', at: 'row' });
      assert.deepStrictEqual([head(w.copy), read(w.copy, 'a.txt'), git(w.copy, 'rev-parse', 'origin/develop'), w.last()], [two, 'two\n', three, shows({ count: 1, at: 'row' })]);
    }
    // a commit made in the moment between that look and the merge is what the box names: not what git says of it, nor the
    // commit's file as one of a merge that stopped halfway. When another branch was taken then, or the commits were pulled
    // by another git, whose work ours met, there is nothing to say
    for (const [meanwhile, said, left] of [
      [(w) => commit(w.copy, 'mine', { 'a.txt': 'mine\n' }), "Not pulled: develop has 1 commit of its own, so it can't just move forward.", 1],
      [(w) => { git(w.copy, 'switch', '-q', '-c', 'other'); commit(w.copy, 'mine'); }, null, null],
      [(w) => { git(w.copy, 'merge', '-q', '--ff-only', 'origin/develop'); write(w.copy, { '.git/index.lock': '' }); }, null, null],
    ]) {
      const w = world(); w.push('two', { 'a.txt': 'two\n' }); await w.look();
      const boxes = []; w.store.onChange(() => boxes.push(w.last() && w.last().why && w.last().why.text));
      let first = true;
      w.runs = async (cmd, args, opts) => {
        const its = args.includes('merge') && first; if (its) { first = false; meanwhile(w); }
        const r = await runProcess(cmd, args, opts); if (its) fs.rmSync(path.join(w.copy, '.git/index.lock'), { force: true });
        return its && r.code === 0 ? { code: 128, stdout: '', stderr: 'fatal: too late\n' } : r;
      };
      await w.store.pull(w.copy, { login: 'lee', at: 'row' });
      assert.deepStrictEqual([boxes.filter(Boolean), w.gitRan('merge').length, w.last() && w.last().text, w.pulled], [said ? [said] : [], 1, left && '1 commit behind', []], said || 'nothing said');
    }
    // but a merge that failed is said when git can't tell, right after it, where the branch is
    {
      const w = world(); w.push('two'); await w.look();
      let failed = false, lost = false;
      w.runs = async (cmd, args, opts) => {
        if (args.includes('merge')) { failed = true; return { code: 3, stdout: '', stderr: '' }; }
        if (failed && !lost && args.includes('rev-list')) { lost = true; return { code: 128, stdout: '', stderr: '' }; }
        return runProcess(cmd, args, opts);
      };
      await w.store.pull(w.copy, { login: 'lee', at: 'row' });
      assert.deepStrictEqual([lost, w.last().why.items], [true, ['git merge failed (exit 3)']]);
    }
    // pulled in a terminal while it fetched, with a commit of its own on top: there is nothing left to get, or to say
    {
      const w = world();
      w.push('two'); await w.look();
      w.runs = async (cmd, args, opts) => { const r = await runProcess(cmd, args, opts); if (args.includes('fetch')) { git(w.copy, 'merge', '-q', 'origin/develop'); commit(w.copy, 'mine'); } return r; };
      const pull = w.store.pull(w.copy, { login: 'lee', at: 'row' });
      const told = []; w.store.onChange(() => told.push(w.last() && w.last().why)); await pull;
      assert.deepStrictEqual([w.last(), told, w.gitRan('merge'), w.gitRan('log'), w.pulled], [null, [null], [], [], []]);
    }
    // one at a time, and nothing else reads it meanwhile; with nothing to get, nothing is run
    {
      const w = world();
      w.push('two');
      await w.store.pull(w.copy, { login: 'lee', at: 'row' });
      assert.strictEqual(w.ran.length, 0, 'never looked at');
      await w.look();
      let go; w.hold = new Promise((r) => { go = r; });
      const pull = w.store.pull(w.copy, { login: 'lee', at: 'row' });
      await until(() => w.gitRan('remote.origin.url').length === 2, 'its address read');
      const ran = w.ran.length;
      w.store.refresh();
      await Promise.all([w.store.pull(w.copy, { login: 'lee', at: 'other' }), w.look(), w.store.recount(w.copy)]);
      assert.deepStrictEqual([w.ran.length, w.last()], [ran, shows({ count: 1, pulling: true, at: 'row' })]);
      go(); await pull;
      assert.deepStrictEqual([w.gitRan('fetch').length, w.last()], [1, null]);
      await w.store.pull(w.copy, { login: 'lee', at: 'row' });
      assert.strictEqual(w.gitRan('fetch').length, 1);
    }
    // an answer of GitHub's from before the pull says nothing after it: here of a commit lee has taken back since
    {
      const w = world();
      w.push('two'); await w.look();
      w.push('taken back'); w.store.refresh();
      let go; const wait = new Promise((r) => { go = r; });
      w.after = () => wait;
      const n = w.asked.length, look = w.look();
      await until(() => w.asked.length > n, 'GitHub asked');
      w.after = null;
      git(w.lee, 'commit', '-q', '--amend', '--allow-empty', '-m', 'instead'); git(w.lee, 'push', '-q', '--force', 'origin', 'HEAD:develop');
      await w.store.pull(w.copy, { login: 'lee', at: 'row' });
      const told = w.told.length;
      assert.deepStrictEqual([head(w.copy), w.last()], [head(w.lee), null]);
      go(); await look;
      assert.deepStrictEqual([w.last(), w.told.length], [null, told]);
    }
    // so it is with whatever a look was at when the pull began, git's answers or GitHub's: it says nothing after it, and
    // runs and asks nothing more
    for (const step of ['rev-list --left-right', 'rev-list --count', 'config --get-all', 'tip', 'ahead']) {
      const w = world(), two = w.push('two');
      w.push('three');
      git(w.copy, 'fetch', '-q', w.bare, '+refs/heads/*:refs/remotes/origin/*');
      w.push('four'); await w.look();
      git(w.copy, 'merge', '-q', '--ff-only', two);
      const tip = w.push('five'); w.store.refresh();
      let go, held = false; const wait = new Promise((r) => { go = r; });
      const hold = async (at) => { if (at && !held) { held = true; await wait; } };
      w.runs = async (cmd, args, opts) => { const r = await runProcess(cmd, args, opts); await hold(args.slice(2).join(' ').startsWith(step)); return r; };
      w.after = ([what]) => hold(what === step);
      const look = w.look();
      await until(() => held, step);
      await w.store.pull(w.copy, { login: 'lee', at: 'row' });
      const now = () => [head(w.copy), w.last(), w.told.length, w.ran.length, w.asked.length], pulled = now();
      assert.deepStrictEqual(pulled.slice(0, 2), [tip, null], step);
      go(); await look;
      assert.deepStrictEqual(now(), pulled, step);
    }
    // nor does it take the copy for one on the branch it was on then
    {
      const w = world(), all = ['-q', w.bare, '+refs/heads/*:refs/remotes/origin/*'];
      git(w.copy, 'branch', '-q', 'main'); git(w.copy, 'push', '-q', w.bare, 'main');
      w.push('two'); w.push('on main', {}, 'main'); git(w.copy, 'fetch', ...all); await w.look();
      let go, held = false; const wait = new Promise((r) => { go = r; });
      w.runs = async (cmd, args, opts) => { const r = await runProcess(cmd, args, opts); if (!held && args.includes('--left-right')) { held = true; await wait; } return r; };
      const look = w.look();
      await until(() => held, 'the copy read');
      git(w.copy, 'switch', '-q', 'main');
      await w.store.pull(w.copy, { login: 'lee', at: 'row' });
      go(); await look;
      assert.deepStrictEqual(w.last(), shows({ branch: 'main', count: 2 }));
    }
    // the box is closed by hand, by the next pull, and by there being nothing left to get, or another branch
    {
      const w = world();
      commit(w.copy, 'mine'); w.push('two'); await w.look();
      const refuse = async () => { await w.store.pull(w.copy, { login: 'lee', at: 'row' }); assert.ok(w.last().why); };
      await refuse();
      const told = w.told.length;
      w.store.close(w.copy);
      assert.deepStrictEqual([w.last(), w.told.length], [shows({ count: 1 }), told + 1]);
      w.store.close(w.copy); w.store.close('/nowhere');
      assert.strictEqual(w.told.length, told + 1);
      await refuse();
      const pull = w.store.pull(w.copy, { login: 'lee', at: 'there' });
      assert.deepStrictEqual([w.last().why, w.last().at], [null, 'there']);
      await pull; assert.ok(w.last().why);
      git(w.copy, 'reset', '-q', '--hard', 'origin/develop');
      await w.store.recount(w.copy);
      assert.strictEqual(w.last(), null);
      w.push('three'); w.store.refresh(); await w.look();
      assert.deepStrictEqual(w.last(), shows({ count: 1 }), 'the arrow back, without it');
      commit(w.copy, 'mine again'); await refuse();
      git(w.copy, 'switch', '-q', '-c', 'main'); git(w.copy, 'fetch', '-q', w.bare, '+refs/heads/develop:refs/remotes/origin/main');
      await w.store.recount(w.copy);
      git(w.copy, 'switch', '-q', 'develop'); await w.store.recount(w.copy);
      assert.deepStrictEqual([w.last().why, w.last().at], [null, null]);
      // another branch that goes with the same one of GitHub's, too
      await refuse();
      git(w.copy, 'switch', '-q', '-c', 'feat/b', '--track', 'origin/develop'); git(w.copy, 'reset', '-q', '--hard', 'HEAD~1');
      await w.store.recount(w.copy);
      assert.deepStrictEqual(w.last(), shows({ branch: 'feat/b', of: 'develop', count: 1 }));
    }
    // the fetches under way when the part stops are stopped with it, the branch list's own too; another that is over by then
    // makes no difference to them
    {
      const w = world();
      w.push('two'); await w.look();
      let begun = 0, stopped = 0;
      w.runs = (cmd, args, opts) => (!args.includes('fetch') ? runProcess(cmd, args, opts) : ++begun === 2 ? Promise.resolve({ code: 0, stdout: '', stderr: '' })
        : new Promise((_, no) => opts.signal.addEventListener('abort', () => { stopped++; no(new Error('The operation was aborted')); })));
      const pull = w.store.pull(w.copy, { login: 'lee', at: 'row' });
      await until(() => begun === 1, 'the pull at it');
      assert.deepStrictEqual(await w.store.fetch(w.copy, 'lee'), { ok: true });
      const listed = w.store.fetch(w.copy, 'lee');
      await until(() => begun === 3, 'two under way');
      w.store.dispose(); await Promise.all([pull, listed]);
      assert.deepStrictEqual([stopped, w.gitRan('merge'), w.logged], [2, [], []]);
    }
    // nor is one begun once it has stopped, while the account's token was being read
    {
      const w = world();
      w.push('two'); await w.look();
      let go; w.hold = new Promise((r) => { go = r; });
      const pull = w.store.pull(w.copy, { login: 'lee', at: 'row' });
      await until(() => w.gitRan('remote.origin.url').length === 2, 'its address read');
      w.store.dispose(); go(); await pull;
      assert.deepStrictEqual([w.gitRan('fetch'), w.logged], [[], []]);
    }
    // nor is what one brought merged then
    {
      const w = world();
      w.push('two'); await w.look();
      const at = head(w.copy);
      w.runs = async (cmd, args, opts) => { const r = await runProcess(cmd, args, opts); if (args.includes('fetch')) w.store.dispose(); return r; };
      await w.store.pull(w.copy, { login: 'lee', at: 'row' });
      assert.deepStrictEqual([head(w.copy), w.gitRan('fetch').length, w.gitRan('merge'), w.logged], [at, 1, [], []]);
    }

    // ---- the files it writes ----
    // A copy with files that are Git LFS's, and one that goes through a filter of the user's own, and an update to them on
    // GitHub. `how` is what Git LFS's filter does here with a file, once it has noted it, whether git gives it the account's
    // token when asked for one, and whether it finds the token where Git LFS's logs would show it. The other one notes its
    // file, and whether it finds the token anywhere. `filtered()` is what the two have noted.
    const BIG = { '.gitattributes': '*.bin filter=lfs\n*.own filter=own\n', 'same.bin': 's', 'old.bin': 'o', 'gone.bin': 'g', 'it.own': 'o' };
    const NEWS = { 'a.txt': 'two\n', 'old.bin': 'n', 'deep/né w.bin': 'new', 'it.own': 'n' };
    const newGit = tries(tmp, '--attr-source=HEAD', 'version') !== null;   // 2.41 or later: some of what follows needs it
    const credential = (what, more = '') => `printf 'protocol=https\\nhost=github.com\\n${more}\\n' | git credential ${what} 2>/dev/null`;
    const filteredWorld = async ({ how = 'cat', required = true, base = BIG, news = NEWS, ...o } = {}) => {
      const w = world(o), log = path.join(w.dir, 'filtered'), shown = (where) => `${where} | grep -q -e ${TOKEN} -e ${B64} && echo shown >> '${log}'\n`;
      w.push('one more', base); git(w.copy, 'pull', '-q', '--ff-only', w.bare, 'develop');
      const notes = `asked=$(${credential('fill')} | sed -n 's/^password=//p')\necho "$1 \${asked:+asked $asked}" >> '${log}'\n${shown("env | grep '^GIT_'")}`;
      write(w.dir, { 'lfs.sh': notes + how + '\n', 'own.sh': `echo "$1" >> '${log}'\n${shown('env')}cat\n`, filtered: '' });
      for (const [name, must] of [['lfs', required], ['own', true]]) {
        for (const [k, v] of [['smudge', `sh '${path.join(w.dir, name + '.sh')}' %f`], ['clean', 'cat'], ['required', String(must)]]) git(w.copy, 'config', `filter.${name}.${k}`, v);
      }
      git(w.lee, 'rm', '-q', '--ignore-unmatch', 'gone.bin'); fs.symlinkSync('a.txt', path.join(w.lee, 'link.bin'));
      w.tip = w.push('two', news);
      await w.look();
      w.at = head(w.copy); w.ran.length = 0;
      // those got before the merge come in any order, as they go through together
      const { run } = w, noted = () => read(w.dir, 'filtered').split('\n').filter(Boolean).map((l) => l.trim()); let first;
      w.run = (cmd, args, opts) => { if (args.includes('merge')) first = noted().length; return run(cmd, args, opts); };
      w.filtered = () => [...noted().slice(0, first).sort(), ...(first === undefined ? [] : noted().slice(first))];
      w.pull = () => w.store.pull(w.copy, { login: 'lee', at: 'row' });
      w.status = () => git(w.copy, 'status', '--short');
      return w;
    };
    // Git LFS's, the new ones and the changed ones, go through its filter before any file is written, signed in, so it has
    // them here when the merge, which isn't, writes them; what they come to is thrown away as it comes. A filter of the
    // user's own has nothing to get from GitHub: it runs in the merge only, and never sees the token
    {
      const w = await filteredWorld();
      w.runs = async (cmd, args, opts) => { const r = await runProcess(cmd, args, opts); if (args.includes('--filters')) w.said = [r, w.status(), head(w.copy)]; return r; };
      await w.pull();
      assert.deepStrictEqual(w.said, [{ code: 0, stdout: '', stderr: '' }, '', w.at]);
      assert.deepStrictEqual(w.filtered(), [`deep/né w.bin asked ${TOKEN}`, `old.bin asked ${TOKEN}`, 'deep/né w.bin', 'it.own', 'old.bin']);
      assert.deepStrictEqual([head(w.copy), w.last(), w.status(), read(w.copy, 'old.bin')], [w.tip, null, '', 'n']);
      assert.strictEqual(w.gitRan('fetch').length, 1, 'and nothing fetched twice, this being a whole clone');
    }
    // each is given the token the account has by then: one kept from before may have run out, before the fetch or during it
    {
      const w = await filteredWorld();
      w.kept = 'gho_ran_out';
      w.runs = async (cmd, args, opts) => { const r = await runProcess(cmd, args, opts); if (args.includes('fetch')) w.kept = 'gho_ran_out'; return r; };
      await w.pull();
      assert.deepStrictEqual([head(w.copy), w.last(), w.gitRan('fetch').map((r) => r.signedIn)], [w.tip, null, [true]]);
      assert.deepStrictEqual(w.filtered().slice(0, 2), [`deep/né w.bin asked ${TOKEN}`, `old.bin asked ${TOKEN}`]);
    }
    // no git that is given the token runs the copy's hooks, nor the program it may be set to ask which files changed, which
    // git runs whenever it reads its index, and the gits that Git LFS runs do too
    {
      const w = await filteredWorld({ how: 'git status >/dev/null\ncat' }), seen = path.join(w.dir, 'seen');
      fs.writeFileSync(path.join(w.copy, '.git/hooks/watch'), `#!/bin/sh\necho asked >> '${seen}'\nenv >> '${seen}'\nprintf 'now\\0/\\0'\n`, { mode: 0o755 });
      git(w.copy, 'config', 'core.fsmonitor', '.git/hooks/watch'); git(w.copy, 'update-index', '--fsmonitor'); git(w.copy, 'status');
      assert.ok(/^asked$/m.test(read(w.dir, 'seen')), 'git runs it');
      await w.pull();
      const said = read(w.dir, 'seen');
      assert.deepStrictEqual([head(w.copy), w.last(), said.includes(TOKEN), said.includes(B64)], [w.tip, null, false, false]);
      const off = w.ran.filter((r) => r.secret);
      assert.deepStrictEqual([off.length > 3, off.filter((r) => NO_HOOKS.some((a, i) => r.args[i] !== a)).map((r) => r.args)], [true, []]);
    }
    // they go through seven at a time, and each once; but two with the same content one after the other, as Git LFS would get
    // it twice at the same time
    {
      const at = path.join(tmp, 'at once'); fs.mkdirSync(at); fs.writeFileSync(path.join(tmp, 'counts'), '');
      const names = Array.from({ length: 20 }, (_, i) => `n${10 + i}.bin`);
      const w = await filteredWorld({ news: Object.fromEntries(names.map((n, i) => [n, i < 2 ? 'same' : n])),
        how: `text=$(cat)\nmkdir "${at}/$text" || echo 99 >> '${tmp}/counts'\nls '${at}' | wc -l >> '${tmp}/counts'\nsleep 0.2\nrmdir "${at}/$text"\nprintf %s "$text"` });
      await w.pull();
      const most = Math.max(...read(tmp, 'counts').split('\n').map(Number));
      assert.ok(most > 1 && most <= 7, `${most} at once`);
      assert.deepStrictEqual([head(w.copy), w.last(), w.gitRan('--filters').length], [w.tip, null, 7]);
      assert.deepStrictEqual(read(w.dir, 'filtered').split('\n').filter((l) => / asked /.test(l)).map((l) => l.split(' ')[0]).sort(), names);
    }
    // one that fails there, whichever it is, stops the pull with nothing changed, where the merge would leave some files new
    // and some gone; what is said is why, without the token, and not each download before it
    for (const bad of ['deep/né w.bin', 'old.bin']) {
      const how = `[ "$1" = '${bad}' ] || exec cat\nfor i in 1 2 3 4; do echo "Downloading $1 (12 MB)" >&2; done; echo "Error downloading $1: $asked" >&2; exit 1`;
      const w = await filteredWorld({ how });
      await w.pull();
      const b = w.last();
      assert.deepStrictEqual(b, shows({ count: 1, at: 'row', why: why('Not pulled: the new files could not be made ready.', b.why.items, 'Nothing here was changed.') }));
      assert.deepStrictEqual([b.why.items[0], b.why.items.length], [`Error downloading ${bad}: ***`, 3]);
      assert.deepStrictEqual([head(w.copy), w.status(), w.gitRan('merge'), w.pulled], [w.at, '', [], []]);
      assert.notStrictEqual(tries(w.copy, 'merge', '-q', '--ff-only', 'origin/develop'), '');
      assert.notStrictEqual(w.status(), '', 'as the merge does by itself');
    }
    // a token GitHub refuses there is given once: Git LFS says so to git and asks again, for as long as it is given one. No
    // window asks for a password then, as the end of this file checks
    {
      const refuse = credential('reject', `username=x-access-token\\npassword=${TOKEN}\\n`);
      const w = await filteredWorld({ how: `${refuse}\necho "again: $(${credential('fill')})" >> '${path.join(tmp, 'again')}'\nexit 1` });
      const kept = process.env.TMPDIR; process.env.TMPDIR = path.join(w.dir, 'tmp'); fs.mkdirSync(process.env.TMPDIR);
      try { await w.pull(); } finally { if (kept === undefined) delete process.env.TMPDIR; else process.env.TMPDIR = kept; }
      assert.match(read(tmp, 'again'), /^(again: \n){1,2}$/, 'the other file may be stopped before it asks');
      assert.deepStrictEqual([fs.readdirSync(path.join(w.dir, 'tmp')), w.last().why.text], [[], 'Not pulled: the new files could not be made ready.']);
    }
    // with no token to be had, they go through by the user's own settings, and nothing is asked in a terminal no one sees
    {
      const w = await filteredWorld();
      git(w.copy, 'remote', 'set-url', 'origin', w.bare); w.token = '';
      await w.pull();
      assert.deepStrictEqual([w.last(), w.filtered()], [null, ['deep/né w.bin', 'old.bin', 'deep/né w.bin', 'it.own', 'old.bin']]);
      assert.deepStrictEqual(w.gitRan('--filters').map((r) => [r.signedIn, r.asks]), [[false, false], [false, false]]);
    }
    // one git may do without stops nothing, as in the merge
    {
      const w = await filteredWorld({ how: 'exit 1', required: false });
      await w.pull();
      assert.deepStrictEqual([head(w.copy), w.last(), read(w.copy, 'old.bin')], [w.tip, null, 'n']);
    }
    // files that are Git LFS's only from this update on, by the attributes that come with them
    if (newGit) {
      const w = await filteredWorld({ how: 'exit 1', base: { 'old.bin': 'o' }, news: { ...BIG, 'old.bin': 'n' } });
      await w.pull();
      assert.deepStrictEqual([w.last().why.text, head(w.copy), w.status()], ['Not pulled: the new files could not be made ready.', w.at, '']);
    }
    // a filter that is one program for all the files, as Git LFS's own is, does as well
    {
      const w = await filteredWorld();
      git(w.copy, 'config', '--unset', 'filter.lfs.smudge'); git(w.copy, 'config', 'filter.lfs.process', 'false');
      await w.pull();
      assert.deepStrictEqual([w.last().why.text, head(w.copy), w.gitRan('merge')], ['Not pulled: the new files could not be made ready.', w.at, []]);
    }
    // and when git can't say which files are new, which are Git LFS's, or how big they are, nothing is changed
    for (const [question, stderr, said] of [['diff-tree', 'fatal: no\n', 'fatal: no'], ['check-attr', '', 'git could not get the files (exit 128)'],
      ['cat-file --batch-check', 'fatal: no\n', 'fatal: no'], ['cat-file --batch$', 'fatal: no\n', 'fatal: no']]) {
      const w = await filteredWorld();
      w.runs = async (cmd, args, opts) => (new RegExp(question).test(args.join(' ')) ? { code: 128, stdout: '', stderr } : runProcess(cmd, args, opts));
      await w.pull();
      assert.deepStrictEqual([w.last().why, head(w.copy), w.status(), w.gitRan('merge')], [why('Not pulled: the new files could not be made ready.', [said], 'Nothing here was changed.'), w.at, '', []], question);
    }
    // an update with none of Git LFS's among its new files (one removed, a link of such a name) has nothing got for it; and
    // no file is looked at where git has no Git LFS and the clone is a whole one, nor where the branch can't move anyway
    {
      const w = await filteredWorld({ news: { 'a.txt': 'two\n' } });
      await w.pull();
      assert.deepStrictEqual([w.last(), fs.existsSync(path.join(w.copy, 'gone.bin')), w.filtered(), w.gitRan('cat-file')], [null, false, [], []]);
      const none = world(); none.push('two', { 'a.txt': 'two\n' }); await none.look(); none.ran.length = 0;
      git(none.copy, 'config', 'filter.own.smudge', 'cat'); git(none.copy, 'config', 'remote.origin.promisor', 'false');
      await none.store.pull(none.copy, { login: 'lee', at: 'row' });
      assert.deepStrictEqual([none.last(), none.gitRan('--diff-filter=d'), none.gitRan('check-attr'), none.gitRan('cat-file')], [null, [], [], []]);
      const own = await filteredWorld(); commit(own.copy, 'mine');
      await own.pull();
      assert.deepStrictEqual([/of its own/.test(own.last().why.text), own.gitRan('diff-tree'), own.filtered()], [true, [], []]);
    }
    // a copy that keeps only some of its folders gets none for the others, which its merge doesn't write; all of them again
    // once it keeps them all, though git leaves its list of folders there, and where git can't say which (before 2.41)
    {
      const news = { ...NEWS, 'art/big.bin': 'n' }, art = (w) => [head(w.copy) === w.tip, w.last(), fs.existsSync(path.join(w.copy, 'art')), w.filtered().filter((l) => l.startsWith('art/'))];
      if (newGit) {
        const some = await filteredWorld({ news });
        git(some.copy, 'sparse-checkout', 'set', 'deep'); git(some.copy, 'config', '--worktree', 'core.sparseCheckout', 'yes'); await some.pull();   // git takes yes for true
        assert.deepStrictEqual(art(some), [true, null, false, []]);
        assert.ok(some.filtered().includes(`deep/né w.bin asked ${TOKEN}`));
      }
      const again = await filteredWorld({ news });
      git(again.copy, 'sparse-checkout', 'set', 'deep'); git(again.copy, 'sparse-checkout', 'disable'); await again.pull();
      assert.deepStrictEqual(art(again), [true, null, true, [`art/big.bin asked ${TOKEN}`, 'art/big.bin']]);
      const old = await filteredWorld({ news });
      git(old.copy, 'sparse-checkout', 'set', 'deep');
      old.runs = async (cmd, args, opts) => (args.includes('check-rules') ? { code: 129, stdout: '', stderr: 'error: unknown subcommand\n' } : runProcess(cmd, args, opts));
      await old.pull();
      assert.deepStrictEqual(art(old), [true, null, false, [`art/big.bin asked ${TOKEN}`]]);
    }
    // that may take minutes, so the branch is looked at again after it: switched meanwhile, neither is moved, and a commit
    // made meanwhile is said
    {
      const during = async (fn) => {
        const w = await filteredWorld(); let times = 0;
        w.runs = async (cmd, args, opts) => { const r = await runProcess(cmd, args, opts); if (args.includes('--filters') && !times++) fn(w); return r; };
        await w.pull();
        assert.ok(times);
        return w;
      };
      const switched = await during((w) => git(w.copy, 'switch', '-q', '-c', 'main'));
      assert.deepStrictEqual([git(switched.copy, 'rev-parse', 'main', 'develop').split('\n'), switched.gitRan('merge')], [[switched.at, switched.at], []]);
      const made = await during((w) => commit(w.copy, 'mine'));
      assert.deepStrictEqual([made.last().why.text, made.gitRan('merge')], ["Not pulled: develop has 1 commit of its own, so it can't just move forward.", []]);
      const stopped = await during((w) => w.store.dispose());
      assert.deepStrictEqual([head(stopped.copy), stopped.gitRan('merge')], [stopped.at, []]);
      // when GitHub's branch has a newer commit here by then, or this one is further behind, what that needs is got as well
      const more = (w) => { w.tip = w.push('three', { 'late.bin': 'late' }); git(w.copy, 'fetch', '-q', w.bare, '+refs/heads/develop:refs/remotes/origin/develop'); };
      for (const [name, fn] of [['late.bin', more], ...(newGit ? [['same.bin', (w) => git(w.copy, 'reset', '-q', '--hard', 'HEAD~1')]] : [])]) {
        const w = await during(fn);
        assert.deepStrictEqual([head(w.copy) === w.tip, w.last(), w.filtered().filter((l) => l.startsWith(name))], [true, null, [`${name} asked ${TOKEN}`, name]]);
      }
    }
    // git holds a file whole while it goes through its filter, so those of 32 MB or more go one after another, and the
    // others beside them. A pointer says how much its file is; one that is none, as it was added without Git LFS, is as big
    // as it is here, and isn't read to find that out
    {
      const mb = 1048576, pointer = (n, size) => `version https://git-lfs.github.com/spec/v1\noid sha256:${String(n).padStart(64, '0')}\nsize ${size}\n`;
      const big = { 'b1.bin': pointer(1, 32 * mb), 'b2.bin': pointer(2, 5e9), 'b3.bin': pointer(3, 32 * mb), 'plain.bin': 'x'.repeat(33 * mb) };
      const small = { 's0.bin': pointer(4, 32 * mb - 1), 'text.bin': 'size 5000000000 it says, and is no pointer\n'.repeat(30), ...Object.fromEntries([1, 2, 3, 4, 5, 6, 7].map((n) => [`s${n}.bin`, pointer(10 + n, 5)])) };
      const w = await filteredWorld({ news: { ...big, ...small } }), went = [], asked = [];
      w.runs = (cmd, args, opts) => { if (args.includes('--filters')) went.push(opts.input); else if (args.includes('--batch')) asked.push(opts.input); return runProcess(cmd, args, opts); };
      await w.pull();
      assert.deepStrictEqual([head(w.copy), w.last()], [w.tip, null]);
      const shares = went.map((lines) => lines.trim().split('\n').map((l) => l.split(' ')[1]).sort()), them = Object.keys(big);
      assert.deepStrictEqual([shares.length, shares.filter((names) => names.some((n) => them.includes(n)))], [8, [them.sort()]], 'the big ones in one');
      assert.deepStrictEqual(shares.flat().sort(), [...them, ...Object.keys(small)].sort(), 'and each once');
      const id = (name) => git(w.copy, 'rev-parse', 'HEAD:' + name);
      assert.deepStrictEqual(asked.map((ids) => ids.trim().split('\n').sort()), [[...them, ...Object.keys(small)].filter((n) => !/^(plain|text)/.test(n)).map(id).sort()]);
    }
    // the first that fails stops the others, which may have long to go, and is what is said, wherever it stands among them
    for (const bad of ['deep/né w.bin', 'old.bin']) {
      const on = path.join(tmp, 'going'); fs.writeFileSync(on, '');
      const w = await filteredWorld({ how: `[ "$1" = '${bad}' ] && { echo "Error: $1 is gone" >&2; exit 1; }\nwhile [ -e '${on}' ]; do sleep 0.05; done\necho "$1" >> '${on} on'\ncat` });
      let over = false; const pull = w.pull().then(() => { over = true; });
      try { await until(() => over, 'the pull over'); } finally { fs.rmSync(on); }
      await pull; await new Promise((r) => setTimeout(r, 300));
      assert.deepStrictEqual([w.last().why.text, w.last().why.items[0], fs.existsSync(on + ' on')], ['Not pulled: the new files could not be made ready.', `Error: ${bad} is gone`, false]);
    }
    // so does the part stopping
    {
      const on = path.join(tmp, 'going'); fs.writeFileSync(on, '');
      const w = await filteredWorld({ how: `while [ -e '${on}' ]; do sleep 0.05; done\necho "$1" >> '${on} on'\ncat` });
      let over = false; const pull = w.pull().then(() => { over = true; });
      try {
        await until(() => read(w.dir, 'filtered').trim().split('\n').length === 2, 'both going through');
        w.store.dispose(); await until(() => over, 'the pull over');
      } finally { fs.rmSync(on); }
      await pull; await new Promise((r) => setTimeout(r, 300));
      assert.deepStrictEqual([fs.existsSync(on + ' on'), head(w.copy), w.gitRan('merge'), w.logged], [false, w.at, [], []]);
    }
    // a partial clone has the commits and not the files: they are got in one go, signed in, so the merge needs no network;
    // and when they can't be, nothing is changed, where the merge would have removed a file by then. A submodule's commit
    // is not GitHub's to give here, and an update that only removes files needs none
    {
      const w = world();
      git(w.bare, 'config', 'uploadpack.allowFilter', 'true'); git(w.bare, 'config', 'uploadpack.allowAnySHA1InWant', 'true');
      fs.rmSync(w.copy, { recursive: true }); git(w.dir, 'clone', '-q', '--filter=blob:none', 'file://' + w.bare, w.copy);
      git(w.copy, 'remote', 'set-url', 'origin', SSH);
      git(w.lee, 'rm', '-q', 'b.txt'); fs.symlinkSync('a.txt', path.join(w.lee, 'link'));
      fs.mkdirSync(path.join(w.lee, 'sub')); git(w.lee, 'update-index', '--add', '--cacheinfo', `160000,${'1'.repeat(40)},sub`);
      const tip = w.push('two', { 'a.txt': 'two\n', 'new.txt': 'new\n' }), at = head(w.copy);
      await w.look(); w.ran.length = 0;
      w.runs = async (cmd, args, opts) => (args.includes('--stdin') ? { code: 128, stdout: '', stderr: 'fatal: no\n' } : runProcess(cmd, args, opts));
      await w.store.pull(w.copy, { login: 'lee', at: 'row' });
      assert.deepStrictEqual(w.last().why, why('Not pulled: the new files could not be made ready.', ['fatal: no'], 'Nothing here was changed.'));
      assert.deepStrictEqual([head(w.copy), git(w.copy, 'status', '--short'), w.gitRan('merge')], [at, '', []]);
      w.runs = null; w.ran.length = 0;
      const heads = git(w.copy, 'for-each-ref');
      await w.store.pull(w.copy, { login: 'lee', at: 'row' });
      assert.deepStrictEqual([head(w.copy), w.last(), read(w.copy, 'a.txt'), read(w.copy, 'new.txt'), fs.existsSync(path.join(w.copy, 'b.txt'))], [tip, null, 'two\n', 'new\n', false]);
      const asGitDoes = [...NO_HOOKS, '-c', 'fetch.negotiationAlgorithm=noop', 'fetch', 'origin', '--no-tags', '--no-write-fetch-head', '--recurse-submodules=no', '--stdin'];
      assert.deepStrictEqual(w.gitRan('fetch').map((r) => [r.args, r.signedIn]), [[FETCH, true], [asGitDoes, true]]);
      assert.strictEqual(git(w.copy, 'for-each-ref').replace(tip, at), heads, 'and no ref but the branch moved');
      assert.deepStrictEqual(w.gitRan('check-attr'), [], 'nor is it asked which are Git LFS\'s, where git has none');
      git(w.lee, 'rm', '-q', 'new.txt'); w.push('three'); w.store.refresh(); await w.look(); w.ran.length = 0;
      await w.store.pull(w.copy, { login: 'lee', at: 'row' });
      assert.deepStrictEqual([w.last(), fs.existsSync(path.join(w.copy, 'new.txt')), w.gitRan('fetch').length], [null, false, 1]);
      if (newGit) {   // and one that keeps only some of its folders gets only theirs
        git(w.copy, 'sparse-checkout', 'set', 'deep');
        const last = w.push('four', { 'a.txt': 'four\n', 'art/x.txt': 'x\n' }); w.store.refresh(); await w.look();
        let got = null;
        w.runs = (cmd, args, opts) => { if (args.includes('--stdin')) got = opts.input; return runProcess(cmd, args, opts); };
        await w.store.pull(w.copy, { login: 'lee', at: 'row' });
        assert.deepStrictEqual([head(w.copy), w.last(), read(w.copy, 'a.txt'), got], [last, null, 'four\n', git(w.lee, 'rev-parse', 'HEAD:a.txt') + '\n']);
      }
      // and that is stopped with the part too
      w.push('last', { 'a.txt': 'last\n' }); w.store.refresh(); await w.look(); w.ran.length = 0;
      let stopped = false;
      w.runs = (cmd, args, opts) => (args.includes('--stdin')
        ? new Promise((_, no) => { opts.signal.addEventListener('abort', () => { stopped = true; no(new Error('The operation was aborted')); }); w.store.dispose(); }) : runProcess(cmd, args, opts));
      await w.store.pull(w.copy, { login: 'lee', at: 'row' });
      assert.deepStrictEqual([stopped, w.gitRan('merge'), w.logged], [true, [], []]);
    }
    // one without its folders' lists either gets those first, to know which files are new. None of the copy's hooks sees the
    // token then: here git would tidy up after each fetch, those it makes by itself too, and run a hook and another program.
    // It does so after the merge, which isn't given the token
    {
      const w = world(), seen = path.join(w.dir, 'seen');
      git(w.bare, 'config', 'uploadpack.allowFilter', 'true'); git(w.bare, 'config', 'uploadpack.allowAnySHA1InWant', 'true');
      fs.rmSync(w.copy, { recursive: true }); git(w.dir, 'clone', '-q', '--filter=tree:0', 'file://' + w.bare, w.copy);
      git(w.copy, 'remote', 'set-url', 'origin', SSH);
      for (const [k, v] of [['gc.auto', '1'], ['gc.autoPackLimit', '1'], ['gc.autoDetach', 'false']]) git(w.copy, 'config', k, v);
      fs.writeFileSync(path.join(w.copy, '.git/hooks/pre-auto-gc'), `#!/bin/sh\necho tidying >> '${seen}'\nenv >> '${seen}'\n`, { mode: 0o755 });
      git(w.copy, 'config', 'gc.recentObjectsHook', `echo recent >> '${seen}'; env >> '${seen}'`);   // a program too, though no hook, since git 2.42
      git(w.copy, 'gc', '-q', '--auto'); assert.ok(/^tidying$/m.test(read(w.dir, 'seen')), 'the hook runs');
      const tip = w.push('two', { 'deep/new.txt': 'new\n' }); await w.look();
      await w.store.pull(w.copy, { login: 'lee', at: 'row' });
      const said = read(w.dir, 'seen');
      assert.deepStrictEqual([head(w.copy), w.last(), read(w.copy, 'deep/new.txt')], [tip, null, 'new\n']);
      assert.deepStrictEqual([said.includes(TOKEN), said.includes(B64), said.match(/^tidying$/mg).length > 1], [false, false, true]);
    }
    // the branch list's own Fetch goes the same way, says how it went, and what it brought is counted
    {
      const w = world();
      await w.look();
      w.push('two');
      assert.deepStrictEqual(await w.store.fetch(w.copy, 'lee'), { ok: true });
      await until(() => w.last(), 'counted');
      assert.deepStrictEqual([w.last(), w.gitRan('fetch').map((r) => [r.signedIn, r.args])], [shows({ count: 1 }), [[true, [...NO_HOOKS, ...FETCH.slice(NO_HOOKS.length + DEVELOP.length)]]]], 'the branches the settings name');
      // it says so when git is done, though the count may have to wait: here for four copies GitHub doesn't answer about
      let go; const wait = new Promise((r) => { go = r; });
      w.before = () => wait;
      const n = w.asked.length, others = [0, 1, 2, 3].map((i) => { const d = path.join(w.dir, 'c' + i); git(w.dir, 'clone', '-q', w.bare, d); git(d, 'remote', 'set-url', 'origin', SSH); return w.store.look(d, 'lee'); });
      await until(() => w.asked.length === n + 4, 'four asked');
      w.push('three');
      let said = null; const fetched = w.store.fetch(w.copy, 'lee').then((r) => { said = r; });
      try { await until(() => said, 'the fetch said to be done'); } finally { go(); }
      await Promise.all([fetched, ...others]); w.before = null;
      await until(() => w.last().text === '2 commits behind', 'and counted after them');
      git(w.copy, 'remote', 'set-url', 'origin', path.join(w.dir, 'gone'));
      const f = await w.store.fetch(w.copy, 'lee');
      assert.ok(!f.ok && f.error, 'and why it failed');
      // a copy never looked at can be fetched too
      const other = path.join(w.dir, 'other'); git(w.dir, 'clone', '-q', w.bare, other);
      assert.deepStrictEqual([await w.store.fetch(other, 'lee'), w.store.last(other)], [{ ok: true }, null]);
    }
    assert.strictEqual(fs.existsSync(ASKED) ? read(tmp, 'asked') : '', '', 'no window asked for a password in any of it');
    console.log('BEHIND OK');
    process.exitCode = 0;   // it got here: the 1 set at the top is cleared
  } finally { fs.rmSync(tmp, { recursive: true, force: true }); }
})().catch((e) => { console.error(e); process.exit(1); });
