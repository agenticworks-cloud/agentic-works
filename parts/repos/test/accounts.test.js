'use strict';
// Accounts from two places: every account the gh CLI is logged into, and VS Code's GitHub sign-ins.
const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const v8 = require('v8');
const vm = require('vm');
const { getEventListeners } = require('events');
const { fakeRun, fakeVscode } = require('./stubs.js');
const { createAccounts, runProcess } = require('../src/accounts.js');

const STATUS = 'github.com\n  ✓ Logged in to github.com account contoso-sean (/home/x/.config/gh/hosts.yml)\n  - Active account: true\n\n  ✓ Logged in to github.com account seanahn (keyring)\n  - Active account: false\n';
async function rejects(p) { try { await p; } catch (e) { return e; } throw new Error('expected a rejection'); }
process.exitCode = 1;   // cleared at the end: a promise never kept would end the process quietly, as if all had passed

(async () => {
  // both sources merged, a login in both listed once as gh, hidden ones left out, sorted
  {
    const vscode = fakeVscode({ accounts: [{ id: '1', label: 'seanahn' }, { id: '2', label: 'alice' }, { id: '3', label: 'zed' }], tokens: { seanahn: 'vs-sean', alice: 'vs-alice', zed: 'vs-zed' } });
    const run = fakeRun({ 'gh auth status --hostname github.com': { stdout: '', stderr: STATUS } });   // older gh prints to stderr
    const accounts = createAccounts({ vscode, run, hidden: () => ['zed'] });
    assert.deepStrictEqual(await accounts.list(), [{ login: 'alice', source: 'vscode' }, { login: 'contoso-sean', source: 'gh' }, { login: 'seanahn', source: 'gh' }]);
  }
  // gh missing: only VS Code's accounts, no error
  {
    const vscode = fakeVscode({ accounts: [{ id: '2', label: 'alice' }], tokens: { alice: 'vs-alice' } });
    const enoent = Object.assign(new Error('spawn gh ENOENT'), { code: 'ENOENT' });
    const accounts = createAccounts({ vscode, run: fakeRun({ 'gh auth status --hostname github.com': enoent }), hidden: () => [] });
    assert.deepStrictEqual(await accounts.list(), [{ login: 'alice', source: 'vscode' }]);
  }
  // a gh token is read once, kept in memory, and read again after forget
  {
    const vscode = fakeVscode();
    const run = fakeRun({ 'gh auth status --hostname github.com': { stdout: STATUS }, 'gh auth token --hostname github.com --user seanahn': { stdout: 'gho_sean\n' } });
    const accounts = createAccounts({ vscode, run, hidden: () => [] });
    await accounts.list();
    assert.strictEqual(await accounts.token('seanahn'), 'gho_sean');
    assert.strictEqual(await accounts.token('seanahn'), 'gho_sean');
    assert.strictEqual(run.calls.filter((c) => c.startsWith('gh auth token')).length, 1);
    accounts.forget('seanahn');
    await accounts.token('seanahn');
    assert.strictEqual(run.calls.filter((c) => c.startsWith('gh auth token')).length, 2);
  }
  // a gh token that cannot be read: an 'auth' error that does not show any token
  {
    const vscode = fakeVscode();
    const run = fakeRun({ 'gh auth status --hostname github.com': { stdout: STATUS }, 'gh auth token --hostname github.com --user contoso-sean': { code: 1, stderr: 'no oauth token found for github.com account contoso-sean' } });
    const accounts = createAccounts({ vscode, run, hidden: () => [] });
    await accounts.list();
    const e = await rejects(accounts.token('contoso-sean'));
    assert.strictEqual(e.kind, 'auth');
    assert.ok(/contoso-sean/.test(e.message), e.message);
  }
  // a token GitHub refused isn't given again when gh has another, which is read once for all who say so, together or later;
  // when gh has no other it is, and the refusal stands
  {
    let now = 'first';
    const run = fakeRun({ 'gh auth status --hostname github.com': { stdout: STATUS }, 'gh auth token --hostname github.com --user seanahn': () => ({ stdout: now + '\n' }) });
    const accounts = createAccounts({ vscode: fakeVscode(), run, hidden: () => [] });
    const token = (refused) => accounts.token('seanahn', refused), read = () => run.calls.filter((c) => c.startsWith('gh auth token')).length;
    assert.deepStrictEqual([await Promise.all([token(), token()]), read()], [['first', 'first'], 1], 'asked for by two at once');
    now = 'second';
    assert.deepStrictEqual([await token(), read()], ['first', 1], 'kept until it is refused');
    assert.deepStrictEqual([await Promise.all([token('first'), token(), token('first')]), read()], [['second', 'second', 'second'], 2]);
    assert.deepStrictEqual([await token('first'), read()], ['second', 2]);
    assert.deepStrictEqual([await token('second'), read()], ['second', 3]);
    assert.deepStrictEqual([await token(), read()], ['second', 3]);
  }
  // one that can't be read: all who wait are told, and the next one to ask has gh asked again
  {
    let answer = { code: 1, stderr: 'no oauth token found' };
    const run = fakeRun({ 'gh auth status --hostname github.com': { stdout: STATUS }, 'gh auth token --hostname github.com --user seanahn': () => answer });
    const accounts = createAccounts({ vscode: fakeVscode(), run, hidden: () => [] });
    const token = () => accounts.token('seanahn');
    assert.deepStrictEqual((await Promise.all([rejects(token()), rejects(token())])).map((e) => e.kind), ['auth', 'auth']);
    answer = { stdout: 'back\n' };
    assert.strictEqual(await token(), 'back');
    assert.strictEqual(run.calls.filter((c) => c.startsWith('gh auth token')).length, 2);
  }
  // forgotten while it is being read: whoever asks from then on has it read anew, and what the older reading gives is not
  // kept, whichever of the two ends first
  for (const forget of ['forget', 'forgetAll']) {
    for (const last of ['older', 'newer']) {
      const gives = [];
      const run = fakeRun({ 'gh auth status --hostname github.com': { stdout: STATUS }, 'gh auth token --hostname github.com --user seanahn': () => new Promise((r) => gives.push((t) => r({ stdout: t + '\n' }))) });
      const accounts = createAccounts({ vscode: fakeVscode(), run, hidden: () => [] });
      const token = () => accounts.token('seanahn'), ticks = () => new Promise((r) => setTimeout(r, 5));
      await accounts.list();
      const older = token(); await ticks();
      accounts[forget]('seanahn');
      const newer = token(); await ticks();
      assert.strictEqual(gives.length, 2, forget);
      const ends = [() => gives[0]('before'), () => gives[1]('after')];
      for (const end of last === 'older' ? ends.reverse() : ends) { end(); await ticks(); }
      const kept = token(); await ticks();
      assert.strictEqual(gives.length, 2, `${forget}, the ${last} one last: not read a third time`);
      assert.deepStrictEqual([await older, await newer, await kept], ['before', 'after', 'after'], `${forget}, the ${last} one last`);
    }
  }
  // a VS Code token comes from that account's own session, silently
  {
    const vscode = fakeVscode({ accounts: [{ id: '1', label: 'bob' }, { id: '2', label: 'alice' }], tokens: { bob: 'vs-bob', alice: 'vs-alice' } });
    const accounts = createAccounts({ vscode, run: fakeRun({}), hidden: () => [] });
    await accounts.list();
    assert.strictEqual(await accounts.token('alice'), 'vs-alice');
    const call = vscode._rec.sessionCalls.at(-1);
    assert.strictEqual(call.opts.account.label, 'alice');
    assert.strictEqual(call.opts.silent, true);
    assert.deepStrictEqual(call.scopes, ['repo']);
    vscode.tokens.alice = 'vs-alice-2';
    assert.deepStrictEqual([await accounts.token('alice', 'vs-alice'), await accounts.token('alice')], ['vs-alice-2', 'vs-alice-2']);
    delete vscode.tokens.alice;   // signed out in VS Code
    accounts.forget('alice');
    assert.strictEqual((await rejects(accounts.token('alice'))).kind, 'auth');
  }
  // VS Code's GitHub sign-ins changed: the tokens of its accounts are read anew, gh's is kept. Another provider's say nothing
  {
    const vscode = fakeVscode({ accounts: [{ id: '1', label: 'alice' }, { id: '2', label: 'bob' }], tokens: { alice: 'vs-alice', bob: 'vs-bob' } });
    let gho = 'gho_first';
    const run = fakeRun({ 'gh auth status --hostname github.com': { stdout: STATUS }, 'gh auth token --hostname github.com --user seanahn': () => ({ stdout: gho + '\n' }) });
    const accounts = createAccounts({ vscode, run, hidden: () => [] });
    const tokens = () => Promise.all(['alice', 'bob', 'seanahn'].map((l) => accounts.token(l)));
    assert.deepStrictEqual(await tokens(), ['vs-alice', 'vs-bob', 'gho_first']);
    Object.assign(vscode.tokens, { alice: 'vs-alice-2', bob: 'vs-bob-2' }); gho = 'gho_second';
    vscode._sessionsChanged.fire({ provider: { id: 'microsoft' } });
    assert.deepStrictEqual(await tokens(), ['vs-alice', 'vs-bob', 'gho_first']);
    vscode._sessionsChanged.fire({ provider: { id: 'github' } });
    assert.deepStrictEqual(await tokens(), ['vs-alice-2', 'vs-bob-2', 'gho_first']);
  }
  // adding an account runs VS Code's sign-in with the account picker, and the change is announced
  {
    const vscode = fakeVscode({ addAccount: { id: '9', label: 'carol' } });
    const accounts = createAccounts({ vscode, run: fakeRun({}), hidden: () => [] });
    let changed = 0;
    accounts.onDidChange(() => changed++);
    assert.deepStrictEqual(await accounts.addVsCodeAccount(), { login: 'carol', source: 'vscode' });
    const call = vscode._rec.sessionCalls.at(-1);
    assert.strictEqual(call.opts.createIfNone, true);
    assert.strictEqual(call.opts.clearSessionPreference, true);
    vscode._sessionsChanged.fire({ provider: { id: 'github' } });
    vscode._sessionsChanged.fire({ provider: { id: 'microsoft' } });
    assert.strictEqual(changed, 1);
    assert.deepStrictEqual(await accounts.list(), [{ login: 'carol', source: 'vscode' }]);
  }
  // review fixes: a gh account whose token gh cannot use is still listed (it shows signed out); forgetAll
  {
    const status = 'github.com\n  X Failed to log in to github.com account contoso-sean (keyring)\n  - Active account: true\n  - The token in keyring is invalid.\n  ✓ Logged in to github.com account seanahn (keyring)\n';
    const run = fakeRun({ 'gh auth status --hostname github.com': { code: 1, stdout: status }, 'gh auth token --hostname github.com --user seanahn': { stdout: 't\n' } });
    const accounts = createAccounts({ vscode: fakeVscode(), run, hidden: () => [] });
    assert.deepStrictEqual((await accounts.list()).map((a) => a.login), ['contoso-sean', 'seanahn']);
    await accounts.token('seanahn');
    accounts.forgetAll();
    await accounts.token('seanahn');
    assert.strictEqual(run.calls.filter((c) => c.startsWith('gh auth token')).length, 2);
  }
  // an account gh had no answer about in time is one it has too, and one whose token 2.108 couldn't renew; and in color,
  // which CLICOLOR_FORCE puts into what a program reads, each has its own name still
  {
    const status = '\x1b[0;1;39mgithub.com\x1b[0m\n  \x1b[0;32m✓\x1b[0m Logged in to github.com account \x1b[0;1;39mlee-acme\x1b[0m (keyring)\n'
      + '  \x1b[0;31mX\x1b[0m Timeout trying to log in to github.com account \x1b[0;1;39mlee\x1b[0m (keyring)\n'
      + '  \x1b[0;31mX\x1b[0m Refresh token for github.com account \x1b[0;1;39msam\x1b[0m was rejected\n';
    const accounts = createAccounts({ vscode: fakeVscode(), run: fakeRun({ 'gh auth status --hostname github.com': { stdout: status } }), hidden: () => [] });
    assert.deepStrictEqual(await accounts.list(), [{ login: 'lee', source: 'gh' }, { login: 'lee-acme', source: 'gh' }, { login: 'sam', source: 'gh' }]);
  }
  // whether gh can have another account added: from 2.40 on it holds several, and this part reads them. Asked each time,
  // as it may be installed meanwhile; one that names no version is taken for a new one
  {
    const enoent = Object.assign(new Error('spawn gh ENOENT'), { code: 'ENOENT' });
    let answer = enoent;
    const run = fakeRun({ 'gh --version': () => answer });
    const accounts = createAccounts({ vscode: fakeVscode(), run, hidden: () => [] });
    assert.strictEqual(await accounts.canAddToGh(), false);
    const versions = { '1.14.0': false, '1.40.0': false, '2.4.0': false, '2.39.2': false, '2.40.0': true, '2.108.0': true, '3.0.1': true, DEV: true };
    for (const [version, can] of Object.entries(versions)) {
      answer = { stdout: `gh version ${version} (2026-12-16)\nhttps://github.com/cli/cli/releases/tag/v${version}\n` };
      assert.strictEqual(await accounts.canAddToGh(), can, version);
    }
    assert.deepStrictEqual(new Set(run.calls), new Set(['gh --version']));
  }
  // running a program: it is given what it is to read, and with nothing given its input ends at once; what it prints can
  // be dropped as it comes, its errors kept; one that ends without reading it all just ends
  {
    const node = (code, opts) => runProcess(process.execPath, ['-e', code], opts);
    const echo = 'process.stderr.write("said"); process.stdin.pipe(process.stdout)';
    assert.deepStrictEqual(await node(echo, { input: 'né\n' }), { code: 0, stdout: 'né\n', stderr: 'said' });
    assert.deepStrictEqual(await node(echo), { code: 0, stdout: '', stderr: 'said' });
    assert.deepStrictEqual(await node(echo, { input: 'né\n', drop: true }), { code: 0, stdout: '', stderr: 'said' });
    assert.deepStrictEqual(await node('process.exit(3)', { input: 'x'.repeat(4e6) }), { code: 3, stdout: '', stderr: '' });
  }
  // one that leaves another running, which holds what it prints open: over when that one is, or at its own end, all it
  // printed itself kept
  {
    const on = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'gannet-accounts-')), 'on');
    const LEAVES = 'while [ -e "$1" ]; do sleep 0.05; done & head -c 200000 /dev/zero | tr "\\0" x >&2; echo out; exit 4';
    const printed = { code: 4, stdout: 'out\n', stderr: 'x'.repeat(200000) };
    // what it gave within `ms`, with the other one still running, and what it gave in the end
    const leaves = async (opts, ms) => {
      fs.writeFileSync(on, '');
      let gave = null; const run = runProcess('sh', ['-c', LEAVES, 'sh', on], opts).then((r) => { gave = r; return r; });
      for (const end = Date.now() + ms; !gave && Date.now() < end;) await new Promise((r) => setTimeout(r, 10));
      const early = gave;
      fs.rmSync(on);
      return [early, await run];
    };
    const until = async (test, what) => { for (let i = 0; i < 1500; i++) { if (test()) return; await wait(10); } throw new Error('never: ' + what); };
    const wait = (ms) => new Promise((r) => setTimeout(r, ms)), beats = path.join(path.dirname(on), 'beats'), size = () => fs.statSync(beats).size;
    try {
      assert.deepStrictEqual(await leaves({ atExit: true }, 10000), [printed, printed]);
      assert.deepStrictEqual(await leaves({}, 600), [null, printed]);
      // what the other one prints from then on is read, so that it can go on, and not kept, however much it is
      v8.setFlagsFromString('--expose-gc');
      const gc = vm.runInNewContext('gc'), used = () => { gc(); return process.memoryUsage().heapUsed; };
      for (const to of ['', ' >&2']) {
        fs.writeFileSync(on, ''); fs.writeFileSync(beats, '');
        const before = used();
        await runProcess('sh', ['-c', `(sleep 0.4; head -c 60000000 /dev/zero | tr "\\0" x${to}; echo done > "$2"; while [ -e "$1" ]; do sleep 0.05; done) &`, 'sh', on, beats], { atExit: true });
        await until(() => size() > 0, 'all of it printed');
        const kept = used() - before;
        fs.rmSync(on);
        assert.ok(kept < 2e7, `${kept} bytes kept`);
      }
      // stopped, a program takes along those it started, as git doesn't the one that talks to GitHub for it; and nothing is
      // left to stop once it has ended, when another program may have its number
      const stop = new AbortController();
      fs.writeFileSync(on, ''); fs.writeFileSync(beats, '');
      const run = runProcess('sh', ['-c', '(while [ -e "$1" ]; do echo x >> "$2"; sleep 0.02; done) & wait', 'sh', on, beats], { signal: stop.signal });
      await until(() => size() > 0, 'the other one at work');
      stop.abort();
      await assert.rejects(run, { name: 'AbortError' });
      await wait(200); const n = size(); await wait(300);
      assert.strictEqual(size(), n, 'both gone');
      const { signal } = new AbortController();
      await runProcess('true', [], { signal });
      assert.strictEqual(getEventListeners(signal, 'abort').length, 0);
    } finally { fs.rmSync(path.dirname(on), { recursive: true, force: true }); }
  }
  console.log('ACCOUNTS OK');
  process.exitCode = 0;   // it got here: the 1 set at the top is cleared
})().catch((e) => { console.error(e); process.exit(1); });
