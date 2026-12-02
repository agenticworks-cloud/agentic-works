'use strict';
// A checkout's branches for a repo row's drop-down: listed in order with the current one marked, remote-tracking ones
// narrowed and capped, switching to a local, a remote-only or a new branch, git's error kept and nothing changed when it
// fails, names the page sends checked again here, and fetching. Real git repos in a temporary folder.
const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const childProcess = require('child_process');
const { runProcess } = require('../src/accounts.js');
const B = require('../src/branches.js');

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'gannet-branches-'));
const env = { ...process.env, GIT_CONFIG_GLOBAL: '/dev/null', GIT_CONFIG_NOSYSTEM: '1', GIT_AUTHOR_NAME: 't', GIT_AUTHOR_EMAIL: 't@t', GIT_COMMITTER_NAME: 't', GIT_COMMITTER_EMAIL: 't@t' };
const git = (cwd, ...a) => childProcess.execFileSync('git', a, { cwd, env, stdio: ['ignore', 'pipe', 'pipe'] }).toString().trim();
// commits dated in order, so "committed to last" is certain whatever the clock does
let tick = 0;
const commit = (cwd, msg) => { const d = `${1700000000 + (++tick) * 60} +0000`; childProcess.execFileSync('git', ['commit', '-q', '--allow-empty', '-m', msg], { cwd, env: { ...env, GIT_AUTHOR_DATE: d, GIT_COMMITTER_DATE: d } }); };
// the runner the part uses, with git's own settings switched off as above
const run = (cmd, args, opts = {}) => runProcess(cmd, args, { ...opts, env: { ...env, ...(opts.env || {}), GIT_CONFIG_GLOBAL: '/dev/null', GIT_CONFIG_NOSYSTEM: '1' } });
const recorded = () => { const calls = []; const f = (cmd, args, opts) => { calls.push(args.slice(2).join(' ')); return run(cmd, args, opts); }; f.calls = calls; return f; };
const head = (dir) => git(dir, 'symbolic-ref', '-q', '--short', 'HEAD');

(async () => {
  try {
    // origin, standing in for GitHub: main, then shared, then remote-a, remote-b, Remote-Case, each committed later
    const up = path.join(tmp, 'up');
    fs.mkdirSync(up);
    git(up, 'init', '-q', '-b', 'main');
    commit(up, 'one');
    for (const b of ['shared', 'remote-a', 'remote-b', 'Remote-Case']) { git(up, 'switch', '-q', '-c', b); commit(up, b); }
    git(up, 'switch', '-q', 'main');
    const co = path.join(tmp, 'acme-widgets');
    git(tmp, 'clone', '-q', up, co);
    // local branches: main (current), shared (tracks origin's), old, then newest, each committed later
    git(co, 'switch', '-q', 'shared');
    git(co, 'switch', '-q', '-c', 'old'); commit(co, 'old');
    git(co, 'switch', '-q', '-c', 'newest'); commit(co, 'newest');
    git(co, 'switch', '-q', 'main');

    // listed: the current one first and marked, then the one committed to last first; no remote ones without a query
    {
      const l = await B.listBranches(run, co, '');
      assert.strictEqual(l.current, 'main');
      assert.deepStrictEqual(l.local, [{ name: 'main', current: true }, { name: 'newest', current: false }, { name: 'old', current: false }, { name: 'shared', current: false }]);
      assert.deepStrictEqual([l.remote, l.more, l.create], [[], 0, null]);
    }
    // a query narrows the local ones (any case) and lists origin's that hold it: not origin/HEAD, not one with a local
    // branch of its name
    {
      const l = await B.listBranches(run, co, 'e');
      assert.deepStrictEqual(l.local.map((b) => b.name), ['newest', 'shared'], 'not old, which has no e');
      assert.deepStrictEqual(l.remote, ['Remote-Case', 'remote-b', 'remote-a'], 'committed to last first, any case');
      assert.ok(!l.remote.includes('HEAD') && !l.remote.includes('shared') && !l.remote.includes('main'));
      assert.strictEqual(l.create, 'e', 'no branch is named e, and it is a valid name');
      const r = await B.listBranches(run, co, 'REMOTE');
      assert.deepStrictEqual([r.local, r.remote], [[], ['Remote-Case', 'remote-b', 'remote-a']]);
      assert.strictEqual(r.create, 'REMOTE');
    }
    // a name typed in full that is a branch, here or on origin, offers no new branch; nor does an invalid name
    {
      assert.strictEqual((await B.listBranches(run, co, 'old')).create, null);
      assert.strictEqual((await B.listBranches(run, co, 'remote-a')).create, null);
      for (const bad of ['a..b', 'x y', '-f', '--force', '@{-1}', 'ends.lock', 'a~1']) assert.strictEqual((await B.listBranches(run, co, bad)).create, null, bad);
      assert.strictEqual(await B.validName(run, co, 'feat/new-thing'), true);
    }
    // at most REMOTE_ROWS remote ones, and how many more
    {
      const sha = git(co, 'rev-parse', 'HEAD');
      for (let i = 0; i < 25; i++) git(co, 'update-ref', `refs/remotes/origin/bulk-${i}`, sha);
      const l = await B.listBranches(run, co, 'bulk');
      assert.strictEqual(B.REMOTE_ROWS, 20);
      assert.deepStrictEqual([l.remote.length, l.more], [20, 5]);
      for (let i = 0; i < 25; i++) git(co, 'update-ref', '-d', `refs/remotes/origin/bulk-${i}`);
    }
    // a detached HEAD: no current branch, none marked
    {
      git(co, 'switch', '-q', '--detach', 'HEAD');
      const l = await B.listBranches(run, co, '');
      assert.strictEqual(l.current, null);
      assert.ok(l.local.every((b) => !b.current));
      git(co, 'switch', '-q', 'main');
    }

    // switching: a local branch, with `--` before its name
    {
      const r = recorded();
      assert.deepStrictEqual(await B.switchBranch(r, co, 'local', 'old'), { ok: true });
      assert.strictEqual(head(co), 'old');
      assert.ok(r.calls.includes('switch -- old'), r.calls.join('\n'));
      assert.deepStrictEqual(await B.switchBranch(run, co, 'local', 'old'), { ok: true }, 'the current one: nothing to do');
    }
    // a remote-only branch: git makes the local branch, tracking origin's
    {
      assert.deepStrictEqual(await B.switchBranch(run, co, 'remote', 'remote-a'), { ok: true });
      assert.strictEqual(head(co), 'remote-a');
      assert.strictEqual(git(co, 'rev-parse', '--abbrev-ref', 'remote-a@{upstream}'), 'origin/remote-a');
    }
    // one two remotes have: git does not guess, so it is asked for in full, from origin
    {
      const other = path.join(tmp, 'other');
      git(tmp, 'clone', '-q', '--bare', up, other);
      git(co, 'remote', 'add', 'second', other);
      git(co, 'fetch', '-q', 'second');
      const r = recorded();
      assert.deepStrictEqual(await B.switchBranch(r, co, 'remote', 'remote-b'), { ok: true });
      assert.strictEqual(head(co), 'remote-b');
      assert.strictEqual(git(co, 'rev-parse', '--abbrev-ref', 'remote-b@{upstream}'), 'origin/remote-b');
      assert.ok(r.calls.includes('switch -c remote-b --track origin/remote-b'), r.calls.join('\n'));
      git(co, 'remote', 'remove', 'second');
    }
    // a new branch, from where HEAD is
    {
      const at = git(co, 'rev-parse', 'HEAD');
      assert.deepStrictEqual(await B.switchBranch(run, co, 'create', 'feat/acme-1'), { ok: true });
      assert.strictEqual(head(co), 'feat/acme-1');
      assert.strictEqual(git(co, 'rev-parse', 'HEAD'), at);
    }
    // git refuses (a change the switch would overwrite): its stderr, first lines only, and nothing changed
    {
      git(co, 'switch', '-q', 'main');
      fs.writeFileSync(path.join(co, 'f.txt'), 'on main\n');
      git(co, 'add', 'f.txt'); commit(co, 'f');
      git(co, 'switch', '-q', 'old');
      fs.writeFileSync(path.join(co, 'f.txt'), 'mine\n');   // untracked here, tracked on main
      const r = await B.switchBranch(run, co, 'local', 'main');
      assert.strictEqual(r.ok, false);
      assert.ok(/would be overwritten/.test(r.error), r.error);
      assert.ok(r.error.split('\n').length <= B.ERROR_LINES);
      assert.strictEqual(head(co), 'old');
      assert.strictEqual(fs.readFileSync(path.join(co, 'f.txt'), 'utf8'), 'mine\n');
      fs.rmSync(path.join(co, 'f.txt'));
    }
    // names the page sends are listed again here: unknown ones, those of the wrong kind, and options run nothing
    {
      const r = recorded();
      const cases = [['local', 'nope'], ['local', '-f'], ['local', '--orphan=x'], ['remote', 'main'], ['remote', 'nope'], ['remote', '--detach'],
        ['create', 'old'], ['create', 'remote-b'], ['create', 'a..b'], ['create', '-x'], ['create', '--orphan'], ['create', '@{-1}'], ['other', 'old'],
        ['local', ''], ['local', null], ['local', 42]];
      for (const [kind, name] of cases) {
        const res = await B.switchBranch(r, co, kind, name);
        assert.strictEqual(res.ok, false, `${kind} ${name}`);
        assert.ok(res.error, `${kind} ${name}`);
      }
      assert.ok(!r.calls.some((c) => /^switch/.test(c)), r.calls.join('\n'));
      const options = ['-f', '--orphan=x', '--detach', '-x', '--orphan'];
      assert.ok(!r.calls.some((c) => c.split(' ').some((a) => options.includes(a))), 'no name went to git as an option');
      assert.strictEqual(head(co), 'old');
    }

    // fetch: `git fetch origin`, after which a branch origin has since is listed
    {
      git(up, 'switch', '-q', '-c', 'later'); commit(up, 'later'); git(up, 'switch', '-q', 'main');
      assert.deepStrictEqual((await B.listBranches(run, co, 'later')).remote, []);
      const calls = [];
      const r = (cmd, args, opts) => { calls.push({ args: args.slice(2), env: opts && opts.env }); return run(cmd, args, opts); };
      assert.deepStrictEqual(await B.fetchOrigin(r, co), { ok: true });
      assert.deepStrictEqual(calls[0].args, ['fetch', 'origin']);
      assert.strictEqual(calls[0].env.GIT_TERMINAL_PROMPT, '0', 'never waits on a password prompt');
      assert.deepStrictEqual((await B.listBranches(run, co, 'later')).remote, ['later']);
      // a fetch that fails says why
      git(co, 'remote', 'set-url', 'origin', path.join(tmp, 'gone'));
      const f = await B.fetchOrigin(run, co);
      assert.strictEqual(f.ok, false);
      assert.ok(f.error && f.error.split('\n').length <= B.ERROR_LINES, f.error);
    }
    // git's error, trimmed to its first lines; something when it said nothing
    assert.strictEqual(B.gitError({ code: 1, stderr: '\n a \n\nb\nc\nd\n' }), 'a\nb\nc');
    assert.strictEqual(B.gitError({ code: 2, stderr: '' }, 'git switch failed'), 'git switch failed (exit 2)');

    console.log('BRANCHES OK');
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
})().catch((e) => { console.error(e); process.exit(1); });
