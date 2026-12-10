'use strict';
// Delete… on a workspace's tree (Sean, 2026-12-01): what may go, what a folder holds on no remote, what the box says.
const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFileSync } = require('child_process');
const D = require('../src/deleting.js');
const { runProcess } = require('../src/accounts.js');

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'gannet-del-'));
const git = (cwd, ...a) => execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@t', ...a], { cwd, stdio: 'pipe' }).toString();

// a check left waiting on a promise that never settles would end the process quietly, as if it passed
let finished = false;
process.on('exit', (code) => { if (code === 0 && !finished) { console.error('DELETING: ended before its last check'); process.exitCode = 1; } });

(async () => {
  try {
    const home = path.join(tmp, 'home'), isec = path.join(home, 'isec'), ws = [home, isec];
    fs.mkdirSync(path.join(isec, 'research'), { recursive: true });
    fs.mkdirSync(path.join(isec, 'deep', 'a', 'b', 'c', 'too-deep', '.git'), { recursive: true });
    fs.mkdirSync(path.join(isec, 'node_modules', 'x', '.git'), { recursive: true });
    fs.writeFileSync(path.join(isec, 'note.txt'), 'hello');
    fs.symlinkSync(path.join(tmp, 'elsewhere'), path.join(isec, 'link'));

    // refused: not a path, outside every workspace, the home folder or one holding it, one holding VS Code, gone
    assert.strictEqual(D.refusal('isec', { workspaces: ws, home }), 'not a path');
    assert.match(D.refusal('/etc', { workspaces: ws, home }), /not in a workspace/);
    assert.match(D.refusal(path.join(isec, '..', '..'), { workspaces: ws, home }), /not in a workspace/, '.. does not get out');
    assert.match(D.refusal(home, { workspaces: ws, home }), /holds your home folder/);
    assert.match(D.refusal(path.join(isec, 'research'), { workspaces: ws, home, keep: [path.join(isec, 'research', 'ext', 'src')] }), /holds the VS Code/);
    assert.match(D.refusal(path.join(isec, 'nope'), { workspaces: ws, home }), /is not there/);
    // allowed: a workspace itself (not home), anything in one, a dangling link
    for (const p of [isec, path.join(isec, 'research'), path.join(isec, 'note.txt'), path.join(isec, 'link')]) assert.strictEqual(D.refusal(p, { workspaces: ws, home }), null, p);

    // repos under a folder: three folders down, not in node_modules, a link not followed
    fs.mkdirSync(path.join(isec, 'deep', 'a', 'r', '.git'), { recursive: true });
    assert.deepStrictEqual(D.reposUnder(isec).map((r) => path.relative(isec, r)), ['deep/a/r']);

    // a repo's work on no remote: changed files and commits no remote has
    const r = path.join(isec, 'research');
    git(r, 'init', '-q'); fs.writeFileSync(path.join(r, 'f'), '1'); git(r, 'add', '.'); git(r, 'commit', '-qm', 'one');
    const run = (cmd, args) => runProcess(cmd, args);
    assert.deepStrictEqual(await D.repoState(r, run), { dir: r, full: null, of: null, changed: 0, unpushed: 1 });
    fs.writeFileSync(path.join(r, 'g'), '2'); fs.writeFileSync(path.join(r, 'f'), '3');
    assert.strictEqual((await D.repoState(r, run)).changed, 2);
    assert.deepStrictEqual(await D.repoState(path.join(isec, 'deep', 'a', 'r'), run).then((s) => [s.changed, s.unpushed]), [null, null], 'git could not say');

    // a worktree's branches are its repo's (Sean, 2026-12-02, so a repo with worktrees is counted once): the repo's own
    // checkout counts every branch's commits no remote has; a worktree, its changed files and what its own detached
    // HEAD alone holds, as deleting it leaves its branch in the repo
    {
      const at = path.join(fs.realpathSync(tmp), 'wt'), origin = path.join(at, 'origin.git');
      const main = path.join(at, 'main'), feat = path.join(at, 'main-feat');
      fs.mkdirSync(at);
      git(at, 'init', '-q', '--bare', origin);
      git(at, 'init', '-q', main);
      fs.writeFileSync(path.join(main, 'f'), '1'); git(main, 'add', '.'); git(main, 'commit', '-qm', 'one');
      git(main, 'remote', 'add', 'origin', origin); git(main, 'push', '-q', 'origin', 'HEAD');
      git(main, 'worktree', 'add', '-q', '-b', 'feat', feat);
      for (const n of ['a', 'b']) { fs.writeFileSync(path.join(feat, n), n); git(feat, 'add', '.'); git(feat, 'commit', '-qm', n); }
      fs.writeFileSync(path.join(feat, 'f'), 'changed');
      assert.deepStrictEqual([...D.whoCounts([main, feat], at)], [[main, null], [feat, main]], 'the repo counts its branches; the worktree names it');
      assert.deepStrictEqual([...D.whoCounts([feat], feat)], [[feat, main]], 'the worktree alone: its repo stays, and keeps them');
      const state = async (dir, opts) => { const s = await D.repoState(dir, run, opts); return [s.of, s.changed, s.unpushed]; };
      assert.deepStrictEqual(await state(main), [null, 0, 2], 'feat\'s two commits, on the repo\'s line');
      assert.deepStrictEqual(await state(feat, { of: main }), [main, 1, 0], 'not again on the worktree\'s');
      // a detached HEAD's commits are on no branch: they go with its folder, so they are counted there
      git(feat, 'checkout', '-q', '--detach'); git(feat, 'commit', '-qam', 'c');
      assert.deepStrictEqual(await state(feat, { of: main }), [main, 0, 1]);
      git(main, 'checkout', '-q', '--detach'); fs.writeFileSync(path.join(main, 'g'), 'g'); git(main, 'add', '.'); git(main, 'commit', '-qm', 'd');
      assert.deepStrictEqual(await state(main), [null, 0, 3], 'its branches, and its own detached HEAD');
      // a repo with no commit yet: nothing unpushed, not unknown
      const empty = path.join(at, 'empty');
      git(at, 'init', '-q', empty);
      assert.deepStrictEqual(await state(empty), [null, 0, 0]);
      // a bare repo beside its worktrees goes with their folder: counted once, by the first; one worktree alone, kept
      const x = path.join(at, 'x'), bare = path.join(x, '.bare'), xa = path.join(x, 'a'), xb = path.join(x, 'b');
      fs.mkdirSync(x);
      git(at, 'clone', '-q', '--bare', origin, bare);
      git(bare, 'worktree', 'add', '-q', '-b', 'wa', xa);
      git(bare, 'worktree', 'add', '-q', '-b', 'wb', xb);
      assert.deepStrictEqual([...D.whoCounts([xa, xb], x)], [[xa, null], [xb, bare]]);
      assert.deepStrictEqual([...D.whoCounts([xb], xb)], [[xb, bare]]);
      // a checkout whose .git names a git folder of its own elsewhere: kept there
      const sep = path.join(at, 'sep'), sepGit = path.join(at, 'sep.git');
      git(at, 'init', '-q', '--separate-git-dir', sepGit, sep);
      assert.deepStrictEqual([...D.whoCounts([sep], sep)], [[sep, sepGit]]);
      // a worktree whose repo is gone: nothing names it (git can't read it either)
      const lost = path.join(at, 'lost');
      fs.mkdirSync(lost); fs.writeFileSync(path.join(lost, '.git'), `gitdir: ${path.join(at, 'gone', '.git', 'worktrees', 'lost')}\n`);
      assert.deepStrictEqual([...D.whoCounts([lost], at)], [[lost, null]]);
    }

    // the size walk stops, and says so; it gives way to the extension's other work as it walks (Sean, 2026-12-02: "it
    // takes forever to generate the list on what's not pushed"), and stops when the box closes
    const sized = await D.sizeOf(isec);
    assert.ok(sized.bytes >= 5 && !sized.cut);
    let t = 0;
    assert.strictEqual((await D.sizeOf(isec, { now: () => (t += 5000) })).cut, true);
    {
      let between = 0;
      const walking = D.sizeOf(isec, { slice: 2 });
      setImmediate(() => { between++; });
      await walking;
      assert.ok(between > 0, 'the walk gives way every few entries');
      const stop = new AbortController(); stop.abort();
      assert.strictEqual(await D.sizeOf(isec, { signal: stop.signal }), null, 'a closed box: the walk stops');
    }
    // several rows: one walk over an array, under the one budget
    {
      const f5 = path.join(tmp, 'sized5.txt'), f7 = path.join(tmp, 'sized7.txt');
      fs.writeFileSync(f5, 'hello'); fs.writeFileSync(f7, 'sevenby');
      assert.strictEqual((await D.sizeOf([f5, f7])).bytes, 12);
      assert.strictEqual((await D.sizeOf([f5, f7], { now: () => (t += 5000) })).cut, true, 'the one budget for the whole array');
    }
    assert.strictEqual(D.human(512), '512 bytes');
    assert.strictEqual(D.human(2.7 * 1024 ** 3), '2.7 GB');

    // git asked about a few repos at a time, each answer handed on as it comes; one that doesn't answer in time is
    // given up on and its git stopped, and the others don't wait for it
    {
      const dirs = ['a', 'b', 'c', 'd', 'e'].map((n) => path.join(tmp, 'repos', n));
      let running = 0, most = 0;
      const stopped = [];
      const fake = (cmd, args, opts = {}) => new Promise((resolve, reject) => {
        const dir = args[args.indexOf('-C') + 1], n = path.basename(dir);
        running++; most = Math.max(most, running);
        if (n === 'c') {   // c never answers until stopped
          opts.signal.addEventListener('abort', () => { running--; stopped.push(dir); reject(new Error('aborted')); }, { once: true });
          return;
        }
        const out = args.includes('status') ? (n === 'b' ? ' M x\n?? y\n' : '') : (n === 'd' ? '3\n' : '0\n');
        setTimeout(() => { running--; resolve({ code: 0, stdout: out, stderr: '' }); }, 5);
      });
      const got = [];
      await D.checkRepos(dirs, fake, { limit: 2, lateMs: 200, onEach: (x) => got.push(x) });
      assert.strictEqual(most, 2, 'no more than the limit at once');
      assert.deepStrictEqual(got.map((x) => path.basename(x.dir)), ['a', 'b', 'd', 'e', 'c'], 'c held one place; the others went on in the other');
      const by = Object.fromEntries(got.map((x) => [path.basename(x.dir), x]));
      assert.deepStrictEqual([by.b.changed, by.b.unpushed, by.d.changed, by.d.unpushed], [2, 0, 0, 3]);
      assert.deepStrictEqual([by.c.changed, by.c.unpushed, by.c.late], [null, null, true], 'no answer in time: late');
      assert.ok(!by.a.late);
      assert.deepStrictEqual(stopped, [dirs[2]], 'its git stopped, and no more asked of it');
      // a closed box: what is running stops, nothing more starts, nothing more is handed on
      const stop = new AbortController(), seen = [];
      await D.checkRepos(dirs, fake, { limit: 1, lateMs: 10000, signal: stop.signal, onEach: (x) => { seen.push(x); if (seen.length === 2) stop.abort(); } });
      assert.deepStrictEqual(seen.map((x) => path.basename(x.dir)), ['a', 'b'], 'stopped after the second');
      assert.strictEqual(running, 0, 'no git left running');
    }

    // what the box says, from what is known so far
    {
      const research = { dir: r, full: 'acme/research', changed: 1, unpushed: 2 };
      const tools = { dir: path.join(isec, 'tools'), full: 'acme/tools', changed: 0, unpushed: 0 };
      const big = { dir: path.join(isec, 'big'), full: null, changed: 7570, unpushed: 0 };
      const many = { dir: path.join(isec, 'many'), full: null, changed: 0, unpushed: 599 };
      const odd = { dir: path.join(isec, 'odd'), full: null, changed: null, unpushed: null };
      const slow = { dir: path.join(isec, 'slow'), full: null, changed: null, unpushed: null, late: true };
      // at once: what happens to it, and how many repos; then each answer as it comes
      const first = D.boxModel(isec, { home, workspace: true, total: 6, repos: [] });
      assert.strictEqual(first.title, 'Delete ~/isec?');
      assert.deepStrictEqual(first.lines, ['Goes to the Trash and leaves the Workspaces list.']);
      assert.strictEqual(first.forGood, false);
      assert.strictEqual(first.facts, '6 repos', 'the size once it is counted');
      assert.deepStrictEqual([first.checked, first.total, first.ready], [0, 6, false]);
      assert.strictEqual(first.name, 'isec', 'a whole workspace: its name is typed to delete it, asked at once');
      // every answer in: those with work on no remote, most unpushed first, then most changed; those git couldn't answer
      const all = D.boxModel(isec, { home, workspace: true, total: 6, size: { bytes: 2.7 * 1024 ** 3, cut: true }, repos: [tools, big, slow, odd, research, many] });
      assert.strictEqual(all.facts, '6 repos · over 2.7 GB');
      assert.deepStrictEqual(all.atStake.map((x) => [x.name, x.what]), [['many', '599 unpushed'], ['research', '2 unpushed · 1 changed'], ['big', '7570 changed']]);
      assert.strictEqual(all.atStake[1].dir, r, 'the full path, for its tooltip');
      assert.deepStrictEqual(all.unread.map((x) => [x.name, x.why, x.late]), [['odd', 'git couldn\'t read it', false], ['slow', 'not checked in time', true]]);
      assert.deepStrictEqual([all.checked, all.ready, all.clean], [6, true, null]);
      // a folder in a workspace: its name is asked only when something in it is at stake, or unknown
      const sub = path.join(isec, 'sub');
      assert.strictEqual(D.boxModel(sub, { home, total: 1, repos: [tools] }).name, null, 'all clean: Delete is enough');
      assert.strictEqual(D.boxModel(sub, { home, total: 2, repos: [tools] }).name, null, 'nothing at stake so far');
      assert.strictEqual(D.boxModel(sub, { home, total: 2, repos: [tools, research] }).name, 'sub', 'work on no remote');
      assert.strictEqual(D.boxModel(sub, { home, total: 1, repos: [odd] }).name, 'sub', 'git couldn\'t say');
      assert.strictEqual(D.boxModel(sub, { home, total: 1, repos: [slow] }).name, 'sub', 'not checked in time');
      const none = D.boxModel(sub, { home, total: 0, repos: [], size: { bytes: 12 * 1024, cut: false } });
      assert.deepStrictEqual([none.facts, none.ready, none.name], ['A folder · 12 KB', true, null], 'no repos: ready at once');
      // one clean clone: said so; a repo that is the folder itself goes by the folder's name
      const clone = D.boxModel(tools.dir, { home, total: 1, size: { bytes: 2048, cut: false }, repos: [tools] });
      assert.strictEqual(clone.clean, 'A clone of acme/tools; nothing in it is uncommitted or unpushed.');
      assert.strictEqual(clone.facts, '1 repo · 2.0 KB');
      // one clean worktree: its commits are in its repo, which keeps them; Delete is enough
      const wt = { dir: path.join(isec, 'tools-feat'), full: 'acme/tools', of: tools.dir, changed: 0, unpushed: 0 };
      const lone = D.boxModel(wt.dir, { home, total: 1, repos: [wt] });
      assert.deepStrictEqual([lone.clean, lone.name], ['A worktree of ~/isec/tools, which keeps its commits; nothing in it is uncommitted.', null]);
      assert.deepStrictEqual(D.boxModel(r, { home, total: 1, repos: [research] }).atStake.map((x) => x.name), ['research']);
      // in a remote window: for good; a link: only the link; a file
      const far = D.boxModel(isec, { home, remote: 'jupyter-sahn', workspace: true, total: 0, repos: [] });
      assert.deepStrictEqual(far.lines, ['Deleted for good: this window runs on jupyter-sahn, which has no trash; it also leaves the Workspaces list.']);
      assert.strictEqual(far.forGood, true);
      const link = D.boxModel(path.join(isec, 'link'), { home, isLink: true, isDir: false });
      assert.deepStrictEqual(link.lines, ['Goes to the Trash.', 'A link: only the link goes, not what it points to.']);
      assert.deepStrictEqual([link.facts, link.ready, link.name], ['', true, null]);
      const file = D.boxModel(path.join(isec, 'note.txt'), { home, isDir: false, size: { bytes: 5, cut: false } });
      assert.deepStrictEqual([file.facts, file.ready, file.name], ['A file · 5 bytes', true, null]);
    }
    // several rows (2026-12-05)
    assert.deepStrictEqual(D.fold(['/w/a', '/w/a/b.txt', '/w/c', '/w/a', '/w/ab']), ['/w/a', '/w/c', '/w/ab']);
    assert.deepStrictEqual(D.fold(['/w/a/b.txt', '/w/a']), ['/w/a'], 'a folder chosen after a row in it');
    assert.strictEqual(D.unsavedLine(0), null);
    assert.strictEqual(D.unsavedLine(1), '⚠ It has unsaved changes in an editor, which go too.');
    assert.strictEqual(D.unsavedLine(1, { isDir: true }), '⚠ 1 file in it has unsaved changes in an editor, which go too.');
    assert.strictEqual(D.unsavedLine(2, { isDir: true }), '⚠ 2 files in it have unsaved changes in an editor, which go too.');
    assert.strictEqual(D.unsavedLine(1, { many: true }), '⚠ 1 of them has unsaved changes in an editor, which go too.');
    assert.strictEqual(D.unsavedLine(2, { many: true }), '⚠ 2 of them have unsaved changes in an editor, which go too.');
    assert.strictEqual(D.boxModel('/h/w/f.txt', { home: '/h', isDir: false, unsaved: 1 }).unsaved, '⚠ It has unsaved changes in an editor, which go too.');
    assert.strictEqual(D.boxModel('/h/w/f.txt', { home: '/h', isDir: false }).unsaved, null);
    const vsix = Array.from({ length: 18 }, (_, i) => `/h/aw/agentic-works-1.1.${13 + i}.vsix`);
    const m = D.manyModel(vsix, { home: '/h', folders: 0, files: 18, size: { bytes: 195 * 1024 * 1024, cut: false } });
    assert.deepStrictEqual([m.title, m.lines, m.facts, m.ready, m.name, m.count, m.many, m.forGood, m.unsaved, m.names.length],
      ['Delete 18 files?', ['They go to the Trash.'], '18 files · 195 MB', true, null, 18, true, false, null, 18]);
    assert.deepStrictEqual(m.names[0], { name: 'agentic-works-1.1.13.vsix', dir: vsix[0] });
    const two = D.manyModel(['/h/w/a', '/h/w/b', '/h/w/f.txt'], { home: '/h', remote: 'box1', folders: 2, files: 1, total: 3, unsaved: 2,
      repos: [{ dir: '/h/w/a/r', changed: 1, unpushed: 0 }] });
    assert.deepStrictEqual([two.title, two.lines, two.facts, two.forGood, two.ready, two.name, two.unsaved, two.atStake.map((r) => [r.name, r.what])],
      ['Delete 2 folders and 1 file?', ['Deleted for good: this window runs on box1, which has no trash.'], '2 folders and 1 file · 3 repos',
        true, false, '3', '⚠ 2 of them have unsaved changes in an editor, which go too.', [['r', '1 changed']]]);
    assert.strictEqual(D.manyModel(['/h/w/a', '/h/w/b'], { home: '/h', folders: 2, files: 0 }).title, 'Delete 2 folders?');

    finished = true;
    console.log('DELETING OK');
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
})().catch((e) => { console.error(e); process.exit(1); });
