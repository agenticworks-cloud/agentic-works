'use strict';
// The asker (note 101, "What git is asked"): the one queue that runs git status for checkouts. Four runs at once; a
// listing or the focus asks nothing within 30 s of the last answer; a checkout's runs paced at ten times the last one's
// length, from its start; a run unanswered at 60 s stopped, and its checkout let be for 10 minutes; nothing asked while
// hidden; ⟳ ends every wait. On a fake clock; then real git on a worktree whose git folder is gone, and runProcess
// given a character cut between two reads.
const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { createGitAsker } = require('../src/gitAsk.js');
const { statusArgs } = require('../src/gitStatus.js');
const { runProcess } = require('../src/accounts.js');

const H = 'N... 100644 100644 100644 ' + 'a'.repeat(40) + ' ' + 'b'.repeat(40);
const one = (xy, p) => `1 ${xy} ${H} ${p}`;
const OUT = one('.M', 'a.txt') + '\0';
const ok = { code: 0, stdout: OUT };

// the fake clock: now() gives t; tick(ms) moves t on, running each timer that comes due, in order, at its time; what
// has answered already is heard first, at the time it answered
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

// an asker on the fake clock whose git answers when the test says; answers: [root, its count, the count before]
function make(opts = {}) {
  const runs = [], answers = [];
  const run = (cmd, args, o = {}) => new Promise((resolve, reject) => { runs.push({ cmd, args, signal: o.signal, resolve, reject }); });
  const git = createGitAsker({ run, now: () => t, timers, ...opts });
  git.onAnswer((root, map, prev) => answers.push([root, map && map.count, prev && prev.count]));
  return { git, runs, answers };
}
const dirOf = (r) => r.args[r.args.indexOf('-C') + 1];

(async () => {
  // a listing, then its freshness; a slow checkout's pace; a stuck run
  {
    const { git, runs, answers } = make();
    assert.strictEqual(git.ask('/r', 'listed'), true); await flush();
    assert.deepStrictEqual([git.last('/r'), git.last('/never')], [undefined, undefined], 'not answered yet; never asked');
    assert.deepStrictEqual([runs[0].cmd, runs[0].args], ['git', statusArgs('/r')]);
    runs[0].resolve({ code: 0, stdout: OUT }); await flush();
    assert.deepStrictEqual([git.last('/r').files['a.txt'].letter, answers.at(-1)], ['M', ['/r', 1, undefined]]);
    t += 10000; assert.strictEqual(git.ask('/r', 'listed'), false, 'answered 10 s ago');
    t += 21000; assert.strictEqual(git.ask('/r', 'listed'), true);
    // /v8's run takes 23 s, so the next starts no sooner than 230 s after its start
    git.ask('/v8', 'watch'); await flush(); const v8 = runs.at(-1);
    t += 23000; v8.resolve({ code: 128, stdout: '' }); await flush();
    assert.strictEqual(git.last('/v8'), null, 'a failure');
    const n = runs.length;
    assert.strictEqual(git.ask('/v8', 'watch'), true); await flush(); assert.strictEqual(runs.length, n, 'put off');
    assert.deepStrictEqual([git.ask('/v8', 'own'), git.ask('/v8', 'listed')], [true, true], 'asked sooner: it runs then');
    await tick(230000 - 23000 - 1); assert.strictEqual(runs.length, n);
    await tick(1); assert.strictEqual(runs.length, n + 1, 'once');
    // no answer in 60 s: stopped
    const held = runs.at(-1), k = answers.length;
    await tick(60000); assert.strictEqual(held.signal.aborted, true);
    assert.deepStrictEqual([answers.length, git.last('/v8')], [k, null], 'a stuck run says nothing; its colours stay');
    held.resolve({ code: 0, stdout: OUT }); await flush();
    assert.deepStrictEqual([answers.length, git.last('/v8')], [k, null], 'nor does its answer, come after it was stopped');
    const m = runs.length;
    assert.strictEqual(git.ask('/v8', 'watch'), true); await flush();
    await tick(600000 - 1); assert.strictEqual(runs.length, m, 'not asked for 10 minutes');
    await tick(1); assert.deepStrictEqual([runs.length, dirOf(runs.at(-1))], [m + 1, '/v8']);
    git.dispose();
  }

  // git status for the root, with a signal to stop it; its answer mapped with the checkout's submodules, up to `limit`
  // entries; another code, or a throw, gives null
  {
    const asked = [];
    const { git, runs, answers } = make({ readSubmodules: (root) => { asked.push(root); return ['lib/sub']; }, limit: 1 });
    git.ask('/s', 'listed'); await flush();
    assert.ok(runs[0].signal instanceof AbortSignal && !runs[0].signal.aborted, 'a signal to stop it by');
    runs[0].resolve({ code: 0, stdout: OUT + '? b.txt\0' }); await flush();
    assert.deepStrictEqual(git.last('/s'), { count: 2, files: { 'a.txt': { letter: 'M', colour: 'modified', tip: 'Modified' } }, under: {}, folders: { '': 'modified' }, submodules: { 'lib/sub': false } });
    assert.deepStrictEqual(asked, ['/s']);
    // another code (128: not a repo; null: killed by a signal), or a throw
    git.ask('/f', 'listed'); git.ask('/g', 'listed'); git.ask('/k', 'listed'); await flush();
    runs[1].resolve({ code: 128, stdout: OUT }); runs[2].resolve({ code: null, stdout: OUT }); runs[3].reject(new Error('spawn git ENOENT'));
    await flush();
    assert.deepStrictEqual(answers.slice(1), [['/f', null, undefined], ['/g', null, undefined], ['/k', null, undefined]]);
    assert.deepStrictEqual([git.last('/f'), git.last('/g'), git.last('/k')], [null, null, null]);
    git.dispose();
    const throws = createGitAsker({ run: () => { throw new Error('spawn git EACCES'); }, now: () => t, timers });
    const heard = []; throws.onAnswer((root, map) => heard.push([root, map]));
    assert.strictEqual(throws.ask('/x', 'own'), true); await flush();
    assert.deepStrictEqual([heard, throws.last('/x')], [[['/x', null]], null]);
    throws.dispose();
  }

  // the submodules, when not given, are read from the checkout's .gitmodules
  {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'gannet-gitask-'));
    try {
      fs.writeFileSync(path.join(dir, '.gitmodules'), '[submodule "s"]\n\tpath = lib/sub\n');
      const { git, runs } = make();
      git.ask(dir, 'listed'); await flush();
      runs[0].resolve(ok); await flush();
      assert.deepStrictEqual(git.last(dir).submodules, { 'lib/sub': false });
      git.dispose();
    } finally { fs.rmSync(dir, { recursive: true, force: true }); }
  }

  // within 30 s of the last answer, a failure's too, a listing or the focus asks nothing; a change asks
  {
    const { git, runs } = make();
    git.ask('/a', 'listed'); git.ask('/b', 'focus'); await flush();
    runs[0].resolve(ok); runs[1].resolve({ code: 128, stdout: '' }); await flush();
    t += 29999;
    assert.deepStrictEqual(['listed', 'focus'].flatMap((why) => [git.ask('/a', why), git.ask('/b', why)]), [false, false, false, false]);
    await flush(); assert.strictEqual(runs.length, 2, 'nothing run');
    t += 1;
    assert.deepStrictEqual([git.ask('/a', 'focus'), git.ask('/b', 'listed')], [true, true]);
    await flush(); assert.deepStrictEqual(runs.map(dirOf).slice(2), ['/a', '/b']);
    runs[2].resolve(ok); runs[3].resolve(ok); await flush();
    assert.deepStrictEqual([git.ask('/a', 'watch'), git.ask('/b', 'own')], [true, true], 'answered just now');
    await flush(); assert.deepStrictEqual(runs.map(dirOf).slice(4), ['/a', '/b']);
    git.dispose();
  }

  // one run at a time for a root: changes during its run make one more after it, however many come; a listing or the
  // focus, none
  {
    const { git, runs } = make();
    git.ask('/a', 'listed'); await flush();
    assert.deepStrictEqual([git.ask('/a', 'watch'), git.ask('/a', 'watch'), git.ask('/a', 'watch')], [true, true, true]);
    await flush(); assert.strictEqual(runs.length, 1, 'not while it runs');
    runs[0].resolve(ok); await flush();
    assert.deepStrictEqual(runs.map(dirOf), ['/a', '/a'], 'one more after it');
    assert.deepStrictEqual([git.ask('/a', 'listed'), git.ask('/a', 'focus')], [true, true], 'its answer is coming');
    runs[1].resolve(ok); await tick(1000);
    assert.strictEqual(runs.length, 2, 'and nothing more');
    git.ask('/a', 'own'); await flush(); git.ask('/a', 'own');
    runs[2].resolve(ok); await flush(); assert.strictEqual(runs.length, 4, 'own, as watch');
    runs[3].resolve(ok); await tick(1000); assert.strictEqual(runs.length, 4);
    git.dispose();
  }

  // four runs at once, the others started in the order asked
  {
    const { git, runs } = make();
    const roots = ['/1', '/2', '/3', '/4', '/5', '/6', '/7'];
    assert.deepStrictEqual(roots.map((r) => git.ask(r, 'listed')), roots.map(() => true));
    await flush(); assert.deepStrictEqual(runs.map(dirOf), ['/1', '/2', '/3', '/4']);
    runs[2].resolve(ok); await flush();
    assert.deepStrictEqual(runs.map(dirOf).slice(4), ['/5'], 'one answered, the fifth starts');
    assert.strictEqual(git.ask('/6', 'watch'), true, 'waiting for its place: its answer is coming');
    git.forget('/7');
    runs[0].resolve(ok); runs[1].resolve(ok); await flush();
    assert.deepStrictEqual(runs.map(dirOf).slice(5), ['/6'], '/6 once, and /7, forgotten while it waited, not at all');
    for (const r of runs) r.resolve(ok);
    await tick(1000); assert.strictEqual(runs.length, 6);
    git.dispose();
  }

  // a stuck run gives up its place at once; a change during it is asked 10 minutes after it was stopped
  {
    const { git, runs } = make();
    for (const r of ['/1', '/2', '/3', '/4', '/5']) git.ask(r, 'listed');
    await flush(); git.ask('/1', 'watch');
    await tick(59999); assert.strictEqual(runs.length, 4);
    await tick(1);
    assert.deepStrictEqual([runs.slice(0, 4).map((r) => r.signal.aborted), runs.map(dirOf).slice(4)], [[true, true, true, true], ['/5']]);
    await tick(600000 - 1); assert.strictEqual(runs.length, 5);
    await tick(1); assert.deepStrictEqual(runs.map(dirOf).slice(5), ['/1']);
    git.dispose();
  }

  // a stuck run leaves the colours its checkout had
  {
    const { git, runs, answers } = make();
    git.ask('/c', 'listed'); await flush(); runs[0].resolve(ok); await flush();
    git.ask('/c', 'watch'); await tick(60000);
    assert.strictEqual(runs[1].signal.aborted, true);
    assert.deepStrictEqual([git.last('/c')?.count, answers.length], [1, 1], 'its colours stay; nothing told');
    git.dispose();
  }

  // a forgotten root has no last answer and is not in roots(); its run in flight is neither kept nor told; its pace
  // stays
  {
    const { git, runs, answers } = make();
    git.ask('/f', 'listed'); git.ask('/k', 'listed'); await flush();
    t += 1000; runs[1].resolve(ok); await flush();
    git.forget('/f'); git.forget('/k');
    assert.deepStrictEqual([git.last('/f'), git.last('/k'), git.roots()], [undefined, undefined, []]);
    runs[0].resolve(ok); await flush();
    assert.deepStrictEqual([git.last('/f'), answers.map((a) => a[0])], [undefined, ['/k']], "/f's run, in flight, neither kept nor told");
    assert.deepStrictEqual([git.ask('/f', 'listed'), git.ask('/k', 'listed')], [true, true], 'no answer kept: nothing fresh');
    await flush(); assert.strictEqual(runs.length, 2, 'their pace stays: 1 s runs, so the next 10 s after their start');
    git.forget('/f'); await tick(9000);
    assert.deepStrictEqual(runs.map(dirOf).slice(2), ['/k'], '/f, forgotten while put off, never runs');
    // asked again while its forgotten run goes on: one more run after it, which is kept
    const old = runs[2];
    git.forget('/k');
    assert.strictEqual(git.ask('/k', 'listed'), true);
    old.resolve(ok); await flush();
    assert.deepStrictEqual([git.last('/k'), runs.map(dirOf).slice(3)], [undefined, ['/k']]);
    runs[3].resolve(ok); await flush();
    assert.deepStrictEqual([git.last('/k').count, answers.at(-1)], [1, ['/k', 1, undefined]]);
    git.dispose();
  }

  // hidden, nothing is asked: ask answers false and marks the root, a run put off never starts, a run in flight
  // finishes; shown again, nothing runs by itself, and a marked root's listing runs however fresh its answer
  {
    const { git, runs, answers } = make();
    for (const r of ['/h', '/j', '/k']) git.ask(r, 'watch');
    await flush(); t += 1000; for (const r of runs) r.resolve(ok); await flush();
    assert.strictEqual(git.ask('/h', 'watch'), true, 'put off: a 1 s run, so 10 s from its start');
    git.ask('/i', 'listed'); await flush();
    git.setActive(false);
    assert.deepStrictEqual([git.ask('/h', 'watch'), git.ask('/j', 'focus'), git.ask('/n', 'listed')], [false, false, false]);
    await tick(9000); assert.strictEqual(runs.length, 4, 'the run put off never starts');
    runs[3].resolve(ok); await flush();
    assert.deepStrictEqual(answers.at(-1), ['/i', 1, undefined], 'a run in flight finishes');
    git.setActive(true); await tick(1000); assert.strictEqual(runs.length, 4, 'shown: nothing runs by itself');
    assert.deepStrictEqual(['/h', '/j', '/k'].map((r) => git.ask(r, 'listed')), [true, true, false], '10 s after their answers');
    await flush(); assert.deepStrictEqual(runs.map(dirOf).slice(4), ['/h', '/j']);
    runs[4].resolve(ok); await flush(); t += 10000;
    assert.strictEqual(git.ask('/h', 'listed'), false, 'its mark gone with the run it made');
    assert.deepStrictEqual(git.roots().sort(), ['/h', '/i', '/j', '/k', '/n']);
    git.dispose();
  }

  // marked while its run goes on (asked while hidden, or ⟳), a root's next listing or focus makes one more run after
  // it, as that run began before what marked it
  {
    const { git, runs } = make();
    git.ask('/m', 'listed'); await flush();
    git.setActive(false); git.ask('/m', 'watch'); git.setActive(true);
    assert.strictEqual(git.ask('/m', 'focus'), true);
    runs[0].resolve(ok); await flush();
    assert.deepStrictEqual(runs.map(dirOf), ['/m', '/m'], 'asked while hidden');
    git.ask('/r', 'listed'); await flush(); git.refresh();
    assert.strictEqual(git.ask('/r', 'listed'), true);
    runs[2].resolve(ok); await flush();
    assert.deepStrictEqual(runs.map(dirOf).slice(2), ['/r', '/r'], 'after ⟳');
    git.dispose();
  }

  // hidden, a run waiting for its place, and one more after a run, are dropped too, their roots marked
  {
    const { git, runs } = make();
    for (const r of ['/1', '/2', '/3', '/4', '/5']) git.ask(r, 'listed');
    await flush(); git.ask('/1', 'watch');
    git.setActive(false);
    for (const r of runs) r.resolve(ok);
    await tick(1000); assert.strictEqual(runs.length, 4, 'neither /5 nor /1 again');
    git.setActive(true);
    assert.deepStrictEqual(['/1', '/2', '/5'].map((r) => git.ask(r, 'focus')), [true, false, true]);
    git.dispose();
  }

  // ⟳ ends every pace and stuck wait, drops the runs put off, and marks every root, so the listing that follows asks
  // each one at once
  {
    const { git, runs } = make();
    git.ask('/q', 'listed'); await tick(60000);
    assert.strictEqual(runs[0].signal.aborted, true, 'stuck: not asked for 10 minutes');
    for (const r of ['/p', '/p2', '/s']) git.ask(r, 'watch');
    await flush(); t += 1000; for (const r of runs.slice(1)) r.resolve(ok); await flush();
    assert.strictEqual(git.ask('/p2', 'watch'), true, 'put off: 1 s runs, paced till 10 s from their start');
    const n = runs.length;
    git.refresh(); await flush(); assert.strictEqual(runs.length, n, 'nothing runs by itself');
    assert.deepStrictEqual([git.ask('/p', 'watch'), git.ask('/q', 'watch')], [true, true]);
    await flush(); assert.deepStrictEqual(runs.map(dirOf).slice(n), ['/p', '/q'], 'at once');
    await tick(10000); assert.strictEqual(runs.length, n + 2, 'the run put off is dropped');
    assert.deepStrictEqual([git.ask('/s', 'listed'), git.ask('/p2', 'listed')], [true, true], '10 s after their answers');
    await flush(); assert.deepStrictEqual(runs.map(dirOf).slice(n + 2), ['/s', '/p2']);
    git.dispose();
  }

  // ⟳ during a slow run: the listing after it makes one more run, which starts as that run answers, not paced by it;
  // the pace comes back from the next run on. The same when the run in flight is then stopped as stuck.
  {
    const { git, runs } = make();
    git.ask('/v', 'listed'); await flush();
    t += 5000; git.refresh();
    assert.strictEqual(git.ask('/v', 'listed'), true);
    t += 18000; runs[0].resolve(ok); await flush();
    assert.deepStrictEqual(runs.map(dirOf), ['/v', '/v'], 'at 23 s, as the first answers, not 230 s after its start');
    t += 1000; runs[1].resolve(ok); await flush();
    git.ask('/v', 'watch'); await tick(9000 - 1);
    assert.strictEqual(runs.length, 2, 'a 1 s run: the next 10 s after its start');
    await tick(1); assert.strictEqual(runs.length, 3);
    git.ask('/u', 'listed'); await flush(); const u = runs.at(-1);
    git.refresh(); git.ask('/u', 'listed');
    await tick(60000);
    assert.deepStrictEqual([u.signal.aborted, runs.map(dirOf).slice(4)], [true, ['/u']], 'stopped at 60 s: the next at once');
    git.dispose();
  }

  // the listeners: `last` is set before they hear; a root one forgets stays forgotten; one that throws stops nothing
  {
    const { git, runs, answers } = make();
    const heard = [];
    git.onAnswer(() => { throw new Error('a listener that throws'); });
    git.onAnswer((root, map) => { heard.push(git.last(root) === map); git.forget(root); });
    git.onAnswer(() => heard.push('a listener disposed')).dispose();
    git.ask('/l', 'listed'); await flush();
    runs[0].resolve(ok); await flush();
    assert.deepStrictEqual([answers.length, heard, git.last('/l'), git.roots()], [1, [true], undefined, []]);
    assert.strictEqual(git.ask('/l', 'listed'), true, 'forgotten: no answer to be fresh');
    await flush(); assert.strictEqual(runs.length, 2);
    git.dispose();
  }

  // a throw while making the colour map, or in a listener, is logged with the checkout's name, the answer null and the
  // other listeners told; git failing, not starting or stopped logs nothing (note 101: no message). The roots are
  // named so that no path in a stack could pass for them.
  {
    const logged = [], told = [];
    const readSubmodules = (root) => { if (root === '/acme/mapped') throw new TypeError('a mapping bug'); return []; };
    const { git, runs, answers } = make({ log: (m) => logged.push(m), readSubmodules });
    git.ask('/acme/mapped', 'listed'); await flush(); runs[0].resolve(ok); await flush();
    assert.deepStrictEqual([git.last('/acme/mapped'), answers.at(-1), logged.length], [null, ['/acme/mapped', null, undefined], 1]);
    assert.ok(typeof logged[0] === 'string' && logged[0].includes('/acme/mapped') && logged[0].includes('a mapping bug'), logged[0]);
    for (const r of ['/n', '/o', '/s']) git.ask(r, 'listed');
    await flush();
    runs[1].reject(new Error('spawn git ENOENT')); runs[2].resolve({ code: 128, stdout: '', stderr: 'fatal: not a git repository' });
    await tick(60000); runs[3].reject(new Error('The operation was aborted'));
    await flush();
    assert.deepStrictEqual([runs[3].signal.aborted, answers.length, logged.length], [true, 3, 1], 'nothing more logged');
    git.onAnswer(() => { throw new Error('a listener bug'); });
    git.onAnswer((root) => told.push(root));
    git.ask('/acme/heard', 'listed'); await flush(); runs.at(-1).resolve(ok); await flush();
    assert.deepStrictEqual([told, logged.length], [['/acme/heard'], 2], 'the listener after it still told');
    assert.ok(logged[1].includes('/acme/heard') && logged[1].includes('a listener bug'), logged[1]);
    git.dispose();
  }

  // a listener asking again as it hears, a change having come during the run: still one run at a time
  {
    const { git, runs } = make();
    const sub = git.onAnswer((root) => { sub.dispose(); git.ask(root, 'watch'); });
    git.ask('/w', 'listed'); await flush(); git.ask('/w', 'watch');
    runs[0].resolve(ok); await flush();
    assert.deepStrictEqual(runs.map(dirOf), ['/w', '/w'], 'one more, not two');
    git.dispose();
  }

  // dispose: its runs stopped, its timers cleared, its listeners dropped; asked after, it runs nothing
  {
    const { git, runs, answers } = make();
    git.ask('/d', 'listed'); git.ask('/e', 'listed'); await flush();
    t += 1000; runs[1].resolve(ok); await flush();
    git.ask('/e', 'watch');
    assert.strictEqual(due.length, 2, "/d's stuck timer and /e's run put off");
    git.dispose();
    assert.deepStrictEqual([runs[0].signal.aborted, due.length], [true, 0]);
    runs[0].resolve(ok); await flush();
    assert.deepStrictEqual([git.ask('/d', 'watch'), runs.length, answers.length], [false, 2, 1]);
  }

  // a burst of a thousand changes (an install, a build writing a tracked file): one run at a time, paced
  {
    const { git, runs } = make();
    git.ask('/b', 'watch'); await flush();
    for (let i = 0; i < 1000; i++) git.ask('/b', 'watch');
    t += 2000; runs[0].resolve(ok); await flush();
    for (let i = 0; i < 1000; i++) git.ask('/b', 'watch');
    await tick(18000 - 1); assert.strictEqual(runs.length, 1, 'a 2 s run: the next no sooner than 20 s after its start');
    await tick(1); assert.strictEqual(runs.length, 2);
    runs[1].resolve(ok); await tick(60000); assert.strictEqual(runs.length, 2, 'two thousand changes: one more run');
    git.dispose();
  }

  // a worktree whose git folder is gone (its repo moved, or the worktree pruned): real git fails, so no colours and
  // nothing thrown, and it is still asked
  {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'gannet-gitask-'));
    const home = fs.mkdtempSync(path.join(os.tmpdir(), 'gannet-gitask-home-'));
    try {
      const wt = path.join(tmp, 'wt');
      fs.mkdirSync(wt);
      fs.writeFileSync(path.join(wt, '.git'), `gitdir: ${path.join(tmp, 'gone', '.git', 'worktrees', 'wt')}\n`);
      const env = { ...process.env, HOME: home, GIT_CONFIG_GLOBAL: '/dev/null', GIT_CONFIG_NOSYSTEM: '1' };
      const ran = [], answers = [];
      const run = (cmd, args, opts) => { const p = runProcess(cmd, args, { ...opts, env }); ran.push(p); return p; };
      const git = createGitAsker({ run, now: () => t, timers });
      git.onAnswer((...a) => answers.push(a));
      assert.strictEqual(git.ask(wt, 'listed'), true);
      await flush(); assert.strictEqual((await ran[0]).code, 128, 'git: not a git repository'); await flush();
      t += 30000; assert.strictEqual(git.ask(wt, 'listed'), true, 'asked again');
      await flush(); await ran[1]; await flush();
      assert.deepStrictEqual(answers, [[wt, null, undefined], [wt, null, null]]);
      git.dispose();
    } finally {
      fs.rmSync(tmp, { recursive: true, force: true });
      fs.rmSync(home, { recursive: true, force: true });
    }
  }

  // git's output cut between two reads of the pipe in the middle of a character: it comes whole
  const cut = "const b = Buffer.from('é'), out = [process.stdout, process.stderr]; for (const s of out) s.write(b.subarray(0, 1)); setTimeout(() => { for (const s of out) s.write(Buffer.concat([b.subarray(1), Buffer.from([0])])); }, 50)";
  const r = await runProcess(process.execPath, ['-e', cut]);
  assert.deepStrictEqual([r.stdout, r.stderr], ['é\0', 'é\0'], 'a name cut between two reads comes whole');

  console.log('GIT ASK OK');
})().catch((e) => { console.error(e); process.exit(1); });
