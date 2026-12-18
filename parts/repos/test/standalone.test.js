'use strict';
// Moving from the standalone Gannet extension (seanahn.gannet) to this part: its per-machine state is copied once, and
// the repos it checked out, whose .git/config names its credential shim, are pointed at this part's shim.
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { carryMachineState, repointCheckouts, repointOwnShim, STANDALONE_ID } = require('../src/standalone.js');

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'repos-standalone-'));
(async () => {
try {
  const globalStorage = path.join(tmp, 'globalStorage');
  const old = path.join(globalStorage, STANDALONE_ID);
  const store = path.join(globalStorage, 'agenticworks.agentic-works');
  assert.strictEqual(STANDALONE_ID, 'seanahn.gannet');

  // nothing to carry: nothing happens
  assert.strictEqual(carryMachineState(store), false);
  assert.ok(!fs.existsSync(store), 'nothing written');

  // the standalone's machine.json is copied when this store has none
  fs.mkdirSync(old, { recursive: true });
  fs.writeFileSync(path.join(old, 'machine.json'), '{"gannet.workspaces":["/git"]}');
  assert.strictEqual(carryMachineState(store), true);
  assert.strictEqual(fs.readFileSync(path.join(store, 'machine.json'), 'utf8'), '{"gannet.workspaces":["/git"]}');
  // once only: this store's own is never replaced
  fs.writeFileSync(path.join(store, 'machine.json'), '{"gannet.workspaces":["/mine"]}');
  assert.strictEqual(carryMachineState(store), false);
  assert.strictEqual(fs.readFileSync(path.join(store, 'machine.json'), 'utf8'), '{"gannet.workspaces":["/mine"]}');

  // repos the standalone checked out name its shim, which VS Code deletes with its storage: they are pointed at ours
  {
    const { runProcess } = require('../src/accounts.js');
    const { createLocalRepos } = require('../src/localRepos.js');
    const memo = () => { const m = {}; return { get: (k, d) => (k in m ? m[k] : d), update: async (k, v) => { m[k] = v; } }; };
    const git = (dir, ...a) => require('node:child_process').execFileSync('git', ['-C', dir, ...a], { encoding: 'utf8' });
    const repo = (name, helper) => {
      const d = path.join(tmp, name);
      fs.mkdirSync(d); git(d, 'init', '-q');
      if (helper) { git(d, 'config', '--local', 'credential.https://github.com.helper', ''); git(d, 'config', '--local', '--add', 'credential.https://github.com.helper', helper); }
      return d;
    };
    const ours = repo('ours', `!"${path.join(old, 'gannet-credential')}" contoso-sean`);
    const gh = repo('gh', '!f() { echo gh; }; f');
    const plain = repo('plain');
    const memento = memo();
    const local = createLocalRepos({ memento });
    await local.remember('contoso/ours', { path: ours, login: 'contoso-sean', byGannet: true });
    await local.remember('contoso/gh', { path: gh, login: 'contoso-sean', byGannet: true });
    await local.remember('contoso/plain', { path: plain, login: null, byGannet: false });
    const shim = path.join(store, 'agentic-works-credential');
    assert.strictEqual(await repointCheckouts({ run: runProcess, local, shim }), 1, 'only the one naming the old shim');
    assert.deepStrictEqual(git(ours, 'config', '--local', '--get-all', 'credential.https://github.com.helper').split('\n').filter(Boolean), [`!"${shim}" contoso-sean`]);
    assert.strictEqual(git(ours, 'config', '--local', 'credential.https://github.com.username').trim(), 'contoso-sean');
    assert.ok(git(gh, 'config', '--local', '--get-all', 'credential.https://github.com.helper').includes('echo gh'), 'a gh helper is left');
    assert.strictEqual(await repointCheckouts({ run: runProcess, local, shim }), 0, 'nothing left to do');
  }

  // this store's own old shim, <store>/gannet-credential (this part's name before the folders came under one name): the
  // checkouts on it move to <store>/agentic-works-credential, and it goes once none names it and its program is gone.
  // Only temporary repos, or a fake run, ever see git config.
  {
    const { runProcess } = require('../src/accounts.js');
    const { createLocalRepos } = require('../src/localRepos.js');
    const memo = () => { const m = {}; return { get: (k, d) => (k in m ? m[k] : d), update: async (k, v) => { m[k] = v; } }; };
    const git = (dir, ...a) => require('node:child_process').execFileSync('git', ['-C', dir, ...a], { encoding: 'utf8' });
    const q = (s) => String(s).replace(/(["\\$`])/g, '\\$1');
    const HELPER_KEY = 'credential.https://github.com.helper';
    let n = 0;
    // a fresh store with an old shim running `script`, and a checkout on it (or not), known to a fresh list
    const setUp = async ({ script, onShim = true, withShim = true, byGannet = true, login = 'contoso-sean' }) => {
      const dir = path.join(tmp, `own-${++n}`);
      const own = path.join(dir, 'store');
      fs.mkdirSync(own, { recursive: true });
      const oldShim = path.join(own, 'gannet-credential');
      if (withShim) fs.writeFileSync(oldShim, `#!/bin/sh\n# older\nGANNET_SOCKET_DIR="${q(own)}/sockets" ELECTRON_RUN_AS_NODE=1 exec "${q('/opt/code/code')}" "${q(script)}" "$@"\n`, { mode: 0o700 });
      const co = path.join(dir, 'co');
      fs.mkdirSync(co); git(co, 'init', '-q');
      git(co, 'config', '--local', HELPER_KEY, '');
      git(co, 'config', '--local', '--add', HELPER_KEY, onShim ? `!"${oldShim}" contoso-sean` : '!f() { echo gh; }; f');
      const local = createLocalRepos({ memento: memo() });
      await local.remember('contoso/co', { path: co, login, byGannet });
      return { own, oldShim, co, local, shim: path.join(own, 'agentic-works-credential') };
    };
    const helperOf = (co) => git(co, 'config', '--local', '--get-all', HELPER_KEY).split('\n').filter(Boolean);
    const gone = path.join(tmp, 'extension-folder-gone', 'bin', 'gannet-credential.js');
    const there = path.join(tmp, 'extension-folder-there.js');
    fs.writeFileSync(there, '');

    {
      const s = await setUp({ script: there });
      const r = await repointOwnShim({ store: s.own, shim: s.shim, local: s.local, run: runProcess });
      assert.deepStrictEqual(r, { repointed: 1, removed: false });
      assert.deepStrictEqual(helperOf(s.co), [`!"${s.shim}" contoso-sean`], 'checkouts on this store\'s old shim move to the new one');
      assert.strictEqual(git(s.co, 'config', '--local', 'credential.https://github.com.username').trim(), 'contoso-sean');
    }
    {
      const s = await setUp({ script: gone });
      const r = await repointOwnShim({ store: s.own, shim: s.shim, local: s.local, run: runProcess });
      assert.deepStrictEqual(r, { repointed: 1, removed: true });
      assert.ok(!fs.existsSync(s.oldShim), 'the old shim goes once no checkout names it and its program is gone');
      assert.deepStrictEqual(helperOf(s.co), [`!"${s.shim}" contoso-sean`]);
      assert.deepStrictEqual(await repointOwnShim({ store: s.own, shim: s.shim, local: s.local, run: runProcess }), { repointed: 0, removed: false }, 'and then nothing');
    }
    {
      // a program whose path holds escaped characters is read back as written
      const odd = path.join(tmp, 'odd "dir" $x', 'gannet-credential.js');
      fs.mkdirSync(path.dirname(odd));
      fs.writeFileSync(odd, '');
      const s = await setUp({ script: odd, onShim: false });
      assert.deepStrictEqual(await repointOwnShim({ store: s.own, shim: s.shim, local: s.local, run: runProcess }), { repointed: 0, removed: false });
      assert.ok(fs.existsSync(s.oldShim), 'the old shim stays while the program it runs is there');
      fs.rmSync(odd);
      assert.deepStrictEqual(await repointOwnShim({ store: s.own, shim: s.shim, local: s.local, run: runProcess }), { repointed: 0, removed: true }, 'the program gone, no checkout on it');
    }
    {
      const s = await setUp({ script: there });
      assert.deepStrictEqual(await repointOwnShim({ store: s.own, shim: s.shim, local: s.local, run: runProcess }), { repointed: 1, removed: false });
      assert.ok(fs.existsSync(s.oldShim), 'the old shim stays while the program it runs is there');
    }
    {
      // a repoint that fails: the checkout still names the old shim, so it stays whatever became of its program
      const s = await setUp({ script: gone });
      const calls = [];
      const run = async (cmd, args) => {
        calls.push(args.slice(2).join(' '));
        if (args.includes('--get-all')) return { code: 0, stdout: `!"${s.oldShim}" contoso-sean\n`, stderr: '' };
        return { code: 1, stdout: '', stderr: 'locked' };
      };
      assert.deepStrictEqual(await repointOwnShim({ store: s.own, shim: s.shim, local: s.local, run }), { repointed: 0, removed: false });
      assert.ok(fs.existsSync(s.oldShim), 'the old shim stays while a checkout still names it');
      assert.ok(calls.some((c) => c.includes('--unset-all')), 'it tried');
      assert.deepStrictEqual(helperOf(s.co), [`!"${s.oldShim}" contoso-sean`], 'the fake run changed nothing');
    }
    {
      // a repo found on disk and then pushed "as" an account is known with byGannet false: it is repointed all the same
      const s = await setUp({ script: gone, byGannet: false });
      const r = await repointOwnShim({ store: s.own, shim: s.shim, local: s.local, run: runProcess });
      assert.deepStrictEqual(r, { repointed: 1, removed: true }, 'a Push as checkout (byGannet false) on the old shim moves to the new one, and the old shim then goes');
      assert.deepStrictEqual(helperOf(s.co), [`!"${s.shim}" contoso-sean`]);
      assert.ok(!fs.existsSync(s.oldShim));
    }
    {
      // no login to point it with: it may still run the old shim, which stays
      const s = await setUp({ script: gone, byGannet: false, login: null });
      assert.deepStrictEqual(await repointOwnShim({ store: s.own, shim: s.shim, local: s.local, run: runProcess }), { repointed: 0, removed: false });
      assert.ok(fs.existsSync(s.oldShim), 'a checkout with no login on the old shim keeps it');
      assert.deepStrictEqual(helperOf(s.co), [`!"${s.oldShim}" contoso-sean`], 'and is left as it was');
    }
    {
      // a helper that cannot be read is not known not to name the old shim: git's exit 128, and a run that rejects
      for (const [what, answer] of [['exit 128', async () => ({ code: 128, stdout: '', stderr: 'fatal: not a git repository' })], ['a rejected run', async () => { throw new Error('spawn failed'); }]]) {
        const s = await setUp({ script: gone });
        assert.deepStrictEqual(await repointOwnShim({ store: s.own, shim: s.shim, local: s.local, run: answer }), { repointed: 0, removed: false }, what);
        assert.ok(fs.existsSync(s.oldShim), `a helper that can't be read keeps the old shim (${what})`);
      }
      // exit 1: the key is not set, so the checkout does not name it
      const s = await setUp({ script: gone });
      assert.deepStrictEqual(await repointOwnShim({ store: s.own, shim: s.shim, local: s.local, run: async () => ({ code: 1, stdout: '', stderr: '' }) }), { repointed: 0, removed: true }, 'exit 1: not set, so not naming it');
    }
    {
      // no old shim: nothing is asked of git at all
      const s = await setUp({ script: gone, withShim: false });
      const run = async () => { throw new Error('git must not run'); };
      assert.deepStrictEqual(await repointOwnShim({ store: s.own, shim: s.shim, local: s.local, run }), { repointed: 0, removed: false }, 'nothing when there is no old shim');
    }
    {
      // a shim whose program cannot be read from it stays: it is not known to be gone
      const s = await setUp({ script: gone, onShim: false });
      fs.writeFileSync(s.oldShim, '#!/bin/sh\nexec something-else\n');
      assert.deepStrictEqual(await repointOwnShim({ store: s.own, shim: s.shim, local: s.local, run: runProcess }), { repointed: 0, removed: false });
      assert.ok(fs.existsSync(s.oldShim));
    }
  }

  // running as the standalone itself: nothing to do
  assert.strictEqual(carryMachineState(old), false);
} finally {
  fs.rmSync(tmp, { recursive: true, force: true });
}
console.log('STANDALONE OK');
})().catch((e) => { console.error(e); process.exit(1); });
