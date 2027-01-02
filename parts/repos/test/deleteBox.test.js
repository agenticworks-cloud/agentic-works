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
    const posted = [], removed = [], gones = [], tidied = [];
    let fail = null, failOn = null, goneFails = false, far = null, hold = null, dirty = [];
    const box = createDeleteBox({
      run, home, keep: [path.join(other, 'vsc', 'bin')], lateMs: 150,
      workspaces: () => [home, ws, other],
      remote: () => far, unsaved: () => dirty,
      post: (b) => posted.push(b),
      gone: (t, ids) => { if (goneFails) throw new Error('the page is gone'); gones.push([t, ids, posted.length]); },
      tidy: async (ps, how) => { tidied.push([ps, how]); },
      remove: async (p, how) => { removed.push([p, how]); if (hold) await hold; if (fail && (!failOn || failOn === p)) throw new Error(fail); },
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
    assert.deepStrictEqual(removed, [[ws, { forGood: false }]]);
    assert.deepStrictEqual(tidied, [[[ws], { workspace: true }]]);
    assert.deepStrictEqual(posted.slice(n).map((b) => b && b.state), ['deleting', null]);

    // a folder with no repos: ready at once, Delete is enough
    box.open({ path: plain, at: 'n:plain' });
    assert.deepStrictEqual([last().ready, last().name, last().facts], [true, null, 'A folder']);
    await box.go(last().token, '');
    assert.deepStrictEqual(removed.at(-1), [plain, { forGood: false }]);
    assert.deepStrictEqual(tidied.at(-1), [[plain], { workspace: false }]);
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
    assert.strictEqual(tidied.length, 2, 'the failed delete tidies nothing');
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
    assert.deepStrictEqual(removed.at(-1), [plain, { forGood: true }]);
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

    // another question of a row, asked in the same box (Add to Window's; note 510): the host's words, and a button that
    // runs what it was asked with, once, the box closed first. It takes the place of the box before it, as another bin's
    // does; Cancel runs nothing; a page drawn again gets it again
    const did = [], asks = (name) => ({ at: `n:${name}`, title: `Add ${name}?`, lines: ['One.', 'Two.'], yes: 'Add', does: async () => { did.push([name, last()]); } });
    stopped.length = 0;
    box.open({ path: path.join(ws, 'slow'), at: 'n:slow' });
    const was = last();
    n = posted.length;
    box.ask(asks('a'));
    const first1 = last();
    assert.deepStrictEqual([posted.slice(n), stopped], [[{ token: was.token + 1, at: 'n:a', state: 'asks', rows: true, title: 'Add a?', lines: ['One.', 'Two.'], yes: 'Add' }], ['slow']]);
    await box.go(was.token, '');
    box.cancel(was.token);
    assert.strictEqual(last(), first1, 'a click on the box before it: nothing');
    box.resend();
    assert.deepStrictEqual([posted.length, last()], [n + 2, first1]);
    box.cancel(first1.token);
    await box.go(first1.token, '');
    assert.deepStrictEqual([did, last()], [[], null]);
    box.ask(asks('a')); box.ask(asks('b'));
    const { token } = last(), nRemoved = removed.length;
    n = posted.length;
    await Promise.all([box.go(token, ''), box.go(token, '')]);
    assert.deepStrictEqual([did, posted.slice(n), removed.length], [[['b', null]], [null], nRemoved]);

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
    // several rows (2026-12-05): one box, its paths fixed when it opens; a row in a chosen folder goes with it
    const v = ['v1', 'v2', 'v3'].map((x) => path.join(ws, `${x}.vsix`));
    for (const f of v) fs.writeFileSync(f, 'x'.repeat(10));
    const three = { paths: [plain, path.join(plain, 'x'), file], ids: ['r:plain', 'r:plain/x', 'r:file'], at: 'r:file' };
    box.open(three);
    let s = last();
    assert.deepStrictEqual([s.at, s.rows, s.many, s.title, s.facts, s.names.map((x) => x.name), s.ready, s.name],
      ['r:file', true, true, 'Delete 1 folder and 1 file?', '1 folder and 1 file', ['plain', 'file.txt'], true, null], 'at once, before the size');
    box.open(three);
    assert.strictEqual(last().token, s.token, 'the same rows again: the same box');
    n = posted.length;
    await box.go(s.token, '');
    assert.deepStrictEqual(removed.slice(-2), [[plain, { forGood: false }], [file, { forGood: false }]]);
    assert.deepStrictEqual(posted.slice(n).map((b) => b && [b.state, b.doing]), [['deleting', 1], ['deleting', 2], null]);
    assert.deepStrictEqual(gones.at(-1).slice(0, 2), [s.token, ['r:plain', 'r:plain/x', 'r:file']]);
    assert.strictEqual(posted[gones.at(-1)[2]], null, 'the page is told which went, then the box says its last word');
    assert.deepStrictEqual(tidied.at(-1), [[plain, file], { workspace: false }]);
    // Review Focus 2: one failing, or failing its check just before it goes, fails alone; the rest go; none put back
    const v4 = path.join(ws, 'v4.vsix');
    fs.writeFileSync(v4, 'x');
    box.open({ paths: [...v, v4], ids: ['r:1', 'r:2', 'r:3', 'r:4'], at: 'r:4' });
    s = last();
    fs.rmSync(v4);
    fail = 'locked'; failOn = v[1];
    await box.go(s.token, '');
    assert.deepStrictEqual(removed.slice(-3).map(([p]) => p), v, 'v4 not tried');
    assert.deepStrictEqual(gones.at(-1).slice(0, 2), [s.token, ['r:1', 'r:3']]);
    assert.deepStrictEqual([last().state, last().at, last().count, last().went, last().failed.map((f) => [f.name, f.why])],
      ['report', null, 4, 2, [['v2.vsix', 'locked'], ['v4.vsix', '~/ws/v4.vsix is not there']]]);
    assert.deepStrictEqual(tidied.at(-1), [[v[0], v[2]], { workspace: false }]);
    box.cancel(s.token);
    assert.strictEqual(last(), null, 'Close');
    fail = failOn = null;
    // A2 (final review): a row that stays when its path goes (a repo's, with one copy) is not reported gone
    const st1 = path.join(ws, 'st1.vsix'), st2 = path.join(ws, 'st2.vsix');
    fs.writeFileSync(st1, 'x'); fs.writeFileSync(st2, 'x');
    box.open({ paths: [st1, st2], ids: ['r:st1', 'r:st2'], stays: ['r:st1'], at: 'r:st2' });
    await box.go(last().token, '');
    assert.deepStrictEqual(gones.at(-1).slice(0, 2)[1], ['r:st2'], 'the row that stays is not named');
    assert.deepStrictEqual(tidied.at(-1)[0], [st1, st2], 'its path went all the same');
    fs.writeFileSync(st1, 'x');
    box.open({ paths: [st1], ids: ['r:st1'], stays: ['r:st1'], at: 'r:st1' });
    await box.go(last().token, '');
    assert.deepStrictEqual(gones.at(-1).slice(0, 2)[1], [], 'only that row: none gone');
    // refused when it opens: a path outside the rules; the sidebar's refusal
    box.open({ paths: [file, '/etc/hosts'], ids: ['r:file', 'r:hosts'], at: 'r:hosts' });
    assert.deepStrictEqual([last().state, last().rows, last().error], ['refused', true, "Can't delete: /etc/hosts is not in a workspace."]);
    box.open({ at: 'r:x', refused: 'the rows are in more than one place' });
    assert.deepStrictEqual([last().at, last().state, last().error], ['r:x', 'refused', "Can't delete: the rows are in more than one place."]);
    // a repo at stake in a chosen folder: the count is typed
    box.open({ paths: [path.join(ws, 'b'), file], ids: ['r:b', 'r:file'], at: 'r:file' });
    await until('b', () => last().ready);
    s = last();
    assert.strictEqual(s.name, '2');
    n = removed.length;
    await box.go(s.token, '');
    assert.strictEqual(removed.length, n, 'not without the count');
    box.cancel(s.token);
    // unsaved editors, said; Delete stays ready
    dirty = [file];
    box.open({ paths: [plain, file], ids: ['r:plain', 'r:file'], at: 'r:file' });
    assert.deepStrictEqual([last().unsaved, last().ready], ['⚠ 1 of them has unsaved changes in an editor, which go too.', true]);
    box.open({ paths: [file], ids: ['r:file'], at: 'r:file' });
    assert.deepStrictEqual([last().title, last().unsaved, last().rows], ['Delete ~/ws/file.txt?', '⚠ It has unsaved changes in an editor, which go too.', true]);
    box.cancel(last().token);
    dirty = [];
    // telling the page which rows went throws: files are gone all the same, so the box's last word and tidy still come
    const late = path.join(ws, 'late.txt');
    fs.writeFileSync(late, 'x');
    goneFails = true;
    box.open({ paths: [late], ids: ['r:late'], at: 'r:late' });
    s = last();
    n = tidied.length;
    await box.go(s.token, '');
    goneFails = false;
    assert.strictEqual(last(), null, 'the last word is said');
    assert.deepStrictEqual(tidied.slice(n), [[[late], { workspace: false }]], 'and tidy runs');
    // B4: where Delete may act is roots(), not the listed directories: a path outside them is refused when the box opens,
    // and again just before it goes, when the roots have changed meanwhile
    {
      let rootList = [ws];
      const gone2 = [], removed2 = [], posted2 = [];
      const narrow = createDeleteBox({ run, home, keep: [], lateMs: 150, workspaces: () => [home, ws, other], roots: () => rootList,
        post: (b) => posted2.push(b), gone: (t, ids) => gone2.push(ids), remove: async (p) => { removed2.push(p); } });
      const out = path.join(other, 'out.txt'), inn = path.join(ws, 'inn.txt');
      fs.writeFileSync(out, 'x'); fs.writeFileSync(inn, 'x');
      narrow.open({ paths: [out], ids: ['r:out'], at: 'r:out' });
      assert.deepStrictEqual([posted2.at(-1).state, posted2.at(-1).error], ['refused', `Can't delete: ${out} is not in a workspace.`]);
      narrow.open({ paths: [inn], ids: ['r:inn'], at: 'r:inn' });
      assert.strictEqual(posted2.at(-1).state, 'checking');
      rootList = [other];
      await narrow.go(posted2.at(-1).token, '');
      assert.deepStrictEqual([removed2, gone2.at(-1), posted2.at(-1).state], [[], [], 'failed'], 'refused just before it goes');
      assert.ok(fs.existsSync(inn) && fs.existsSync(out));
    }
    finished = true;
    console.log('DELETE BOX OK');
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
})().catch((e) => { console.error(e); process.exit(1); });
