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

    // the size walk stops, and says so
    assert.ok(D.sizeOf(isec).bytes >= 5 && !D.sizeOf(isec).cut);
    let t = 0;
    assert.strictEqual(D.sizeOf(isec, { now: () => (t += 5000) }).cut, true);
    assert.strictEqual(D.human(512), '512 bytes');
    assert.strictEqual(D.human(2.7 * 1024 ** 3), '2.7 GB');

    // what the box says
    const remote = D.confirmText(path.join(isec, 'research'), { home, remote: 'jupyter-sahn', repos: [{ dir: r, full: 'acme/research', changed: 5, unpushed: 0 }] });
    assert.strictEqual(remote.title, 'Delete ~/isec/research?');
    assert.match(remote.detail, /deleted for good: this window runs on jupyter-sahn/);
    assert.match(remote.detail, /⚠ It holds work that is on no remote: ~\/isec\/research has 5 changed files\./);
    const local = D.confirmText(isec, { home, size: { bytes: 2.7 * 1024 ** 3, cut: true }, workspace: true,
      repos: [{ dir: r, changed: 1, unpushed: 2 }, { dir: path.join(isec, 'tools'), full: 'acme/tools', changed: 0, unpushed: 0 }] });
    assert.match(local.detail, /^It goes to the Trash\./);
    assert.match(local.detail, /research has 1 changed file and 2 unpushed commits/);
    assert.match(local.detail, /over 2\.7 GB, 2 repos\./);
    assert.match(local.detail, /~\/isec is also taken off the Workspaces list\./);
    const clean = D.confirmText(path.join(isec, 'tools'), { home, repos: [{ dir: path.join(isec, 'tools'), full: 'acme/tools', changed: 0, unpushed: 0 }] });
    assert.match(clean.detail, /A clone of acme\/tools; nothing in it is uncommitted or unpushed\./);
    assert.doesNotMatch(clean.detail, /⚠/);
    assert.match(D.confirmText(path.join(isec, 'x'), { home, repos: [{ dir: path.join(isec, 'x'), changed: null, unpushed: 0 }] }).detail, /⚠ git could not say whether ~\/isec\/x/);
    assert.match(D.confirmText(path.join(isec, 'link'), { home, isLink: true, isDir: false }).detail, /only the link goes/);
    console.log('DELETING OK');
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
})().catch((e) => { console.error(e); process.exit(1); });
