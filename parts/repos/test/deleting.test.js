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
    assert.deepStrictEqual(await D.repoState(r, run), { dir: r, full: null, changed: 0, unpushed: 1 });
    fs.writeFileSync(path.join(r, 'g'), '2'); fs.writeFileSync(path.join(r, 'f'), '3');
    assert.strictEqual((await D.repoState(r, run)).changed, 2);
    assert.deepStrictEqual(await D.repoState(path.join(isec, 'deep', 'a', 'r'), run).then((s) => [s.changed, s.unpushed]), [null, null], 'git could not say');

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
    finished = true;
    console.log('DELETING OK');
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
})().catch((e) => { console.error(e); process.exit(1); });
