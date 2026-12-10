'use strict';
// The watch (note 101, "What the watch sees"): which file events of a checkout ask git again, and which folders gained
// or lost files, through a fake file watcher; a burst is one change per window; a worktree's git folders are watched too.
const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { fakeVscode } = require('./stubs.js');
const { createGitWatcher, gitDirsOf, WATCH_WAIT_MS } = require('../src/gitWatch.js');

// the fake clock, as the asker's test has it
let t = 0, ids = 0;
const due = [];
const timers = {
  setTimeout: (fn, ms) => { due.push({ id: ++ids, at: t + ms, fn }); return ids; },
  clearTimeout: (id) => { const i = due.findIndex((d) => d.id === id); if (i >= 0) due.splice(i, 1); },
};
const flush = () => new Promise((r) => setImmediate(r));
async function tick(ms) {
  await flush();
  const end = t + ms;
  for (;;) {
    const next = due.filter((d) => d.at <= end).sort((a, b) => a.at - b.at || a.id - b.id)[0];
    if (!next) break;
    due.splice(due.indexOf(next), 1);
    t = next.at; next.fn(); await flush();
  }
  t = end; await flush();
}

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'gitwatch-'));
const mk = (...p) => { fs.mkdirSync(path.join(tmp, ...p), { recursive: true }); return path.join(tmp, ...p); };
const put = (p, text = '') => { fs.mkdirSync(path.dirname(p), { recursive: true }); fs.writeFileSync(p, text); };

(async () => {
  try {
    assert.strictEqual(WATCH_WAIT_MS, 2000);
    const vscode = fakeVscode();
    const got = [], answers = new Map();
    const w = createGitWatcher({
      vscode, timers, answerOf: (root) => answers.get(root),
      onChange: (root, o) => got.push([root, o.ask, o.dirs.slice().sort()]),
    });
    const live = () => vscode._rec.watchers.filter((x) => !x.disposed);

    const r = mk('r'); mk('r', '.git');
    w.set([r]);
    assert.deepStrictEqual(live().map((x) => [x.glob.base, x.glob.pattern]), [[r, '**']]);
    vscode._fsEvent('change', path.join(r, 'src', 'a.js'));
    await tick(1999); assert.deepStrictEqual(got, []);
    await tick(1); assert.deepStrictEqual(got, [[r, true, []]]);
    for (let i = 0; i < 1000; i++) vscode._fsEvent('create', path.join(r, 'src', `f${i}.js`));
    await tick(2000); assert.deepStrictEqual(got.slice(1), [[r, true, [path.join(r, 'src')]]], 'a burst: one change');
    for (const p of ['.git/objects/ab/cd', '.git/logs/HEAD', '.git/index.lock', '.git/FETCH_HEAD', '.git/fsmonitor--daemon/cookies/1']) vscode._fsEvent('change', path.join(r, p));
    await tick(2000); assert.strictEqual(got.length, 2, "git's own files but index, HEAD and the branches");
    for (const p of ['.git/index', '.git/HEAD', '.git/refs/heads/main', '.git/packed-refs']) { vscode._fsEvent('change', path.join(r, p)); await tick(2000); }
    assert.strictEqual(got.length, 6);
    answers.set(r, { files: { 'x.log': { colour: 'ignored' } }, under: { node_modules: { colour: 'ignored' }, newdir: { colour: 'untracked' } } });
    vscode._fsEvent('change', path.join(r, 'node_modules', 'p', 'i.js')); vscode._fsEvent('change', path.join(r, 'x.log'));
    await tick(2000); assert.strictEqual(got.length, 6, 'ignored: nothing');
    vscode._fsEvent('create', path.join(r, 'node_modules', 'n.js'));
    await tick(2000); assert.deepStrictEqual(got.at(-1), [r, false, [path.join(r, 'node_modules')]], 'a create there names its folder');
    vscode._fsEvent('change', path.join(r, '.gitignore'));
    await tick(2000); assert.deepStrictEqual(got.at(-1), [r, true, []], 'a .gitignore asks');
    vscode._fsEvent('change', path.join(r, 'newdir', 'a.js'));
    await tick(2000); assert.deepStrictEqual(got.at(-1), [r, true, []], 'a folder not ignored asks');
    assert.strictEqual(got.length, 9);
    answers.delete(r);
    vscode._fsEvent('change', path.join(r, 'x.log'));
    await tick(2000); assert.strictEqual(got.length, 10, 'nothing known to be ignored: asks');

    // a worktree
    const m = mk('m', '.git', 'worktrees', 'wt');
    put(path.join(m, 'HEAD'), 'ref: refs/heads/main\n'); put(path.join(m, 'index'));
    put(path.join(m, 'commondir'), '../..\n');
    const wt = mk('wt');
    put(path.join(wt, '.git'), `gitdir: ${m}\n`);
    const mainGit = path.join(tmp, 'm', '.git');
    assert.deepStrictEqual(gitDirsOf(wt), { gitDir: m, commonDir: mainGit });
    put(path.join(wt, '.git'), 'gitdir: ../m/.git/worktrees/wt\n');
    assert.deepStrictEqual(gitDirsOf(wt), { gitDir: m, commonDir: mainGit });
    assert.deepStrictEqual(gitDirsOf(r), { gitDir: path.join(r, '.git'), commonDir: path.join(r, '.git') });
    w.set([wt]);
    assert.ok(vscode._rec.watchers.find((x) => x.glob.base === r).disposed, "r's watcher is disposed");
    assert.deepStrictEqual(live().map((x) => [x.glob.base, x.glob.pattern]),
      [[wt, '**'], [m, '{index,HEAD}'], [mainGit, '{packed-refs,refs/heads/**}']]);
    const n = got.length;
    vscode._fsEvent('change', path.join(m, 'index'));
    await tick(2000); assert.deepStrictEqual(got.slice(n), [[wt, true, []]]);
    vscode._fsEvent('create', path.join(mainGit, 'refs', 'heads', 'x'));
    await tick(2000); assert.deepStrictEqual(got.slice(n + 1), [[wt, true, []]]);
    vscode._fsEvent('change', path.join(m, 'logs', 'HEAD'));
    vscode._fsEvent('change', path.join(mainGit, 'index'));
    await tick(2000); assert.strictEqual(got.length, n + 2, 'logs/HEAD, and the main repo\'s index: nothing');

    // a .git file with no commondir: its folder is both
    const sep = mk('sep', 'gd'); const s = mk('s');
    put(path.join(s, '.git'), `gitdir: ${sep}`);
    assert.deepStrictEqual(gitDirsOf(s), { gitDir: sep, commonDir: sep });
    w.set([s]);
    assert.deepStrictEqual(live().map((x) => [x.glob.base, x.glob.pattern]),
      [[s, '**'], [sep, '{index,HEAD,packed-refs,refs/heads/**}']]);

    // a git folder that is gone
    const g = mk('g'); put(path.join(g, '.git'), 'gitdir: /nowhere\n');
    assert.strictEqual(gitDirsOf(g), null);
    assert.strictEqual(gitDirsOf(mk('nogit')), null);
    w.set([g]);
    assert.deepStrictEqual(live().map((x) => [x.glob.base, x.glob.pattern]), [[g, '**']]);
    const k = got.length;
    vscode._fsEvent('change', path.join(g, 'a.js'));
    await tick(2000); assert.deepStrictEqual(got.slice(k), [[g, true, []]], 'its folder is still asked');

    // an event, then set([])
    vscode._fsEvent('change', path.join(g, 'b.js'));
    w.set([]);
    await tick(2000); assert.strictEqual(got.length, k + 1, 'its window is dropped');
    assert.strictEqual(live().length, 0);
    w.set([r]); w.dispose();
    assert.strictEqual(live().length, 0, 'dispose');
    console.log('GIT WATCH OK');
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
})().catch((e) => { console.error(e); process.exit(1); });
