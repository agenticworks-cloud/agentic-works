'use strict';
// The Delete… box, the host's side (Sean, 2026-12-02: "it takes forever to generate the list on what's not pushed,
// then it shows this giant ugly confirmation dialog"): one box at a time, under the line it is about, filled in as git
// answers; Delete once every repo has answered or had its time, with the name typed when something is at stake.
const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { createDeleteBox } = require('../src/deleteBox.js');

const tmp = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'gannet-box-')));   // a worktree's repo is named by its real path
const until = async (what, ok, ms = 3000) => {
  const end = Date.now() + ms;
  while (!ok()) {
    if (Date.now() > end) throw new Error(`timed out waiting for ${what}`);
    await new Promise((r) => setTimeout(r, 5));
  }
};

// a check left waiting on a promise that never settles would end the process quietly, as if it passed
let finished = false;
process.on('exit', (code) => { if (code === 0 && !finished) { console.error('DELETE BOX: ended before its last check'); process.exitCode = 1; } });

(async () => {
  try {
    const home = path.join(tmp, 'home'), ws = path.join(home, 'ws');
    for (const d of ['a', 'b', 'slow']) fs.mkdirSync(path.join(ws, d, '.git'), { recursive: true });
    fs.mkdirSync(path.join(ws, 'plain', 'x'), { recursive: true });
    const other = path.join(home, 'other');   // another workspace, holding the VS Code this window runs on
    fs.mkdirSync(path.join(other, 'vsc', 'bin'), { recursive: true });
    fs.writeFileSync(path.join(ws, 'file.txt'), 'hello');
    const plain = path.join(ws, 'plain'), file = path.join(ws, 'file.txt');
    // git: a is clean, b has 2 commits on no remote, slow never answers until it is stopped; m and its worktree w share
    // m's branches, so git counts 5 on no remote in either
    const stopped = [];
    const run = (cmd, args, opts = {}) => new Promise((resolve, reject) => {
      const n = path.basename(args[args.indexOf('-C') + 1]);
      if (n === 'slow') { opts.signal.addEventListener('abort', () => { stopped.push(n); reject(new Error('stopped')); }, { once: true }); return; }
      const out = args.includes('status') ? '' : args.includes('rev-list') && (n === 'm' || n === 'w') ? '5\n' : (n === 'b' ? '2\n' : '0\n');
      setTimeout(() => resolve({ code: 0, stdout: out, stderr: '' }), 5);
    });
    const posted = [], removed = [];
    let fail = null, far = null, hold = null;
    const box = createDeleteBox({
      run, home, keep: [path.join(other, 'vsc', 'bin')], lateMs: 150,
      workspaces: () => [home, ws, other],
      remote: () => far,
      post: (b) => posted.push(b),
      remove: async (p, how) => { removed.push([p, how]); if (hold) await hold; if (fail) throw new Error(fail); },
    });
    const last = () => posted.at(-1);

    // a workspace: what it would do, at once, under its line
    box.open({ path: ws, at: 'w:' + ws });
    const first = last();
    assert.deepStrictEqual([first.at, first.state, first.title, first.lines, first.total, first.checked, first.ready, first.name],
      ['w:' + ws, 'checking', 'Delete ~/ws?', ['Goes to the Trash and leaves the Workspaces list.'], 3, 0, false, 'ws']);
    // then each answer as it comes
    await until('a and b', () => last().checked === 2);
    assert.deepStrictEqual(last().atStake.map((x) => [x.name, x.what]), [['b', '2 unpushed']]);
    assert.strictEqual(last().ready, false, 'slow has not answered');
    await box.go(first.token, 'ws');
    assert.deepStrictEqual(removed, [], 'no Delete before every repo has answered or had its time');
    // slow, given up on after its time, its git stopped
    await until('slow', () => last().ready);
    assert.deepStrictEqual(last().unread.map((x) => [x.name, x.why]), [['slow', 'not checked in time']]);
    assert.deepStrictEqual(stopped, ['slow']);
    await until('the size', () => / · \d/.test(last().facts));
    // the name typed wrong, or a Delete for another box: nothing
    await box.go(first.token, 'w');
    await box.go(first.token + 1, 'ws');
    assert.deepStrictEqual(removed, []);
    // the name typed: deleting, then the box goes
    let n = posted.length;
    await box.go(first.token, 'ws');
    assert.deepStrictEqual(removed, [[ws, { forGood: false, workspace: true }]]);
    assert.deepStrictEqual(posted.slice(n).map((b) => b && b.state), ['deleting', null]);

    // a folder with no repos: ready at once, Delete is enough
    box.open({ path: plain, at: 'n:plain' });
    assert.deepStrictEqual([last().ready, last().name, last().facts], [true, null, 'A folder']);
    await box.go(last().token, '');
    assert.deepStrictEqual(removed.at(-1), [plain, { forGood: false, workspace: false }]);
    assert.strictEqual(last(), null);

    // the Trash refusing it: said in the box, which stays until it is closed
    fail = 'the Trash refused it';
    box.open({ path: file, at: 'n:file' });
    const f = last();
    assert.deepStrictEqual([f.facts, f.ready, f.name], ['A file', true, null]);
    await box.go(f.token, '');
    assert.deepStrictEqual([last().state, last().error], ['failed', 'Could not delete ~/ws/file.txt: the Trash refused it']);
    await box.go(f.token, '');
    assert.strictEqual(removed.filter(([p]) => p === file).length, 1, 'not tried again');
    box.cancel(f.token);
    assert.strictEqual(last(), null);
    fail = null;

    // one box at a time: another bin closes the one open, and stops its check; its bin again keeps it as it is
    stopped.length = 0;
    box.open({ path: path.join(ws, 'slow'), at: 'n:slow' });
    const s1 = last();
    box.open({ path: path.join(ws, 'slow'), at: 'n:slow' });
    assert.strictEqual(last().token, s1.token, 'its bin again: the same box');
    n = posted.length;
    box.open({ path: path.join(ws, 'b'), at: 'n:b' });
    assert.deepStrictEqual(stopped, ['slow'], 'the check before stopped');
    assert.deepStrictEqual(posted.slice(n).map((b) => b.at), ['n:b'], 'the new box in its place');
    const s2 = last();
    assert.ok(s2.token > s1.token);
    box.cancel(s1.token);
    assert.notStrictEqual(last(), null, 'Cancel from the box before: nothing');
    // a page drawn again (the view hidden and shown) gets the box again
    n = posted.length;
    box.resend();
    assert.deepStrictEqual([posted.length, last().token], [n + 1, s2.token]);
    // Cancel: gone, its check stopped
    box.cancel(s2.token);
    assert.strictEqual(last(), null);
    n = posted.length;
    box.resend();
    assert.strictEqual(posted.length, n, 'no box, nothing sent');
    stopped.length = 0;
    box.open({ path: path.join(ws, 'slow'), at: 'n:slow' });
    box.cancel(last().token);
    assert.deepStrictEqual([last(), stopped], [null, ['slow']]);
    n = posted.length;
    await new Promise((r) => setTimeout(r, 30));
    assert.strictEqual(posted.length, n, 'a closed box: nothing more from its check or its size count');

    // refused, said in the box: the home folder, one holding the VS Code this window runs on; no Delete
    box.open({ path: home, at: 'w:' + home });
    assert.deepStrictEqual([last().at, last().state, last().error], ['w:' + home, 'refused', 'Can\'t delete: ~ holds your home folder.']);
    box.open({ path: path.join(other, 'vsc'), at: 'n:vsc' });
    assert.deepStrictEqual([last().state, last().error], ['refused', 'Can\'t delete: ~/other/vsc holds the VS Code this window runs on.']);
    n = removed.length;
    await box.go(last().token, 'vsc');
    assert.strictEqual(removed.length, n);
    box.cancel(last().token);

    // in a remote window: deleted for good, as the box says
    far = 'jupyter-sahn';
    box.open({ path: plain, at: 'n:plain' });
    assert.strictEqual(last().forGood, true);
    await box.go(last().token, '');
    assert.deepStrictEqual(removed.at(-1), [plain, { forGood: true, workspace: false }]);
    far = null;

    // a delete under way is not cancelled
    let free;
    hold = new Promise((r) => { free = r; });
    box.open({ path: file, at: 'n:file' });
    const going = box.go(last().token, '');
    assert.strictEqual(last().state, 'deleting');
    box.cancel(last().token);
    assert.strictEqual(last().state, 'deleting');
    free();
    await going;
    assert.strictEqual(last(), null);

    // a repo and its worktree (Sean, 2026-12-02): the repo's branches are counted once, on its own line; a worktree
    // alone is clean, as deleting it leaves its branch in the repo
    const pair = path.join(home, 'pair'), m = path.join(pair, 'm'), w = path.join(pair, 'w');
    fs.mkdirSync(path.join(m, '.git', 'worktrees', 'w'), { recursive: true });
    fs.writeFileSync(path.join(m, '.git', 'worktrees', 'w', 'commondir'), '../..\n');
    fs.mkdirSync(w);
    fs.writeFileSync(path.join(w, '.git'), `gitdir: ${path.join(m, '.git', 'worktrees', 'w')}\n`);
    box.open({ path: pair, at: 'n:pair' });
    await until('m and w', () => last().ready);
    assert.deepStrictEqual(last().atStake.map((x) => [x.name, x.what]), [['m', '5 unpushed']]);
    box.cancel(last().token);
    box.open({ path: w, at: 'n:w' });
    await until('w', () => last().ready);
    assert.deepStrictEqual([last().clean, last().name], ['A worktree of ~/pair/m, which keeps its commits; nothing in it is uncommitted.', null]);
    box.cancel(last().token);
    finished = true;
    console.log('DELETE BOX OK');
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
})().catch((e) => { console.error(e); process.exit(1); });
