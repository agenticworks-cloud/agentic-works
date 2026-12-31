'use strict';
// gh's accounts on github.com (src/ghAccounts.js): read from `gh auth status`, made gh's default, and signed out of gh on
// this computer. Driven here by a fake gh; nothing runs the real one.
const assert = require('node:assert');
const { EventEmitter } = require('node:events');
const path = require('node:path');

const { parseStatus, readAccounts, signedInTo, usedAccount, changeAccount, runGh, STATUS_ARGS, USED_ARGS } = require(path.join(__dirname, '..', 'src', 'ghAccounts'));
const { fakeSpawn, ghWith, statusText, withTimers } = require('./fakeGh');

const tests = [];
const test = (name, fn) => tests.push({ name, fn });

const account = (login, over = {}) => ({ login, signedIn: true, active: false, ...over });

test('parseStatus reads each account, whether it is signed in, and which one gh uses', () => {
  assert.deepStrictEqual(parseStatus(statusText(['lee-acme', { active: true }], ['lee'])), { accounts: [account('lee-acme', { active: true }), account('lee')], single: false });
  // the one gh uses needn't be the first
  assert.deepStrictEqual(parseStatus(statusText(['lee'], ['lee-acme', { active: true }])).accounts, [account('lee'), account('lee-acme', { active: true })]);
  assert.deepStrictEqual(parseStatus('You are not logged into any accounts on github.com. To log in, run: gh auth login\n'), { accounts: [], single: false });
  assert.deepStrictEqual(parseStatus(''), { accounts: [], single: false });
});

test('signedInTo: the names of those that are signed in; none while the accounts aren\'t known', () => {
  assert.deepStrictEqual(signedInTo([account('lee-acme'), account('sam', { signedIn: false }), account('lee')]), ['lee-acme', 'lee']);
  assert.deepStrictEqual(signedInTo(null), []);
});

// gh checks each token online: one GitHub refused, or that couldn't be asked about in time, is an account all the same
test('parseStatus: an account whose token failed, or couldn\'t be checked in time, is there, not signed in', () => {
  const text = statusText(['lee-acme', { active: true, says: 'Failed to log in to' }], ['lee', { says: 'Timeout trying to log in to' }], ['lee_acme']);
  assert.deepStrictEqual(parseStatus(text).accounts, [account('lee-acme', { active: true, signedIn: false }), account('lee', { signedIn: false }), account('lee_acme')]);
  // 2.108, which renews tokens by itself, the one time it finds that it can't: from then on it "failed to log in"
  assert.deepStrictEqual(parseStatus('github.com\n  X Refresh token for github.com account lee was rejected\n  - Active account: true\n').accounts,
    [account('lee', { active: true, signedIn: false })]);
});

test('parseStatus: with color forced on, the names and the flags without the colors', () => {
  assert.deepStrictEqual(parseStatus(statusText({ color: true }, ['lee-acme', { active: true }], ['lee'])).accounts, [account('lee-acme', { active: true }), account('lee')]);
});

// a token in the environment is listed first, and the same account may be stored too
test('parseStatus: an account listed twice is one, as gh had it first', () => {
  assert.deepStrictEqual(parseStatus(statusText(['lee', { active: true, from: 'GH_TOKEN' }], ['lee', { says: 'Failed to log in to' }], ['sam'])).accounts, [account('lee', { active: true }), account('sam')]);
  assert.deepStrictEqual(parseStatus(statusText(['sam'], ['lee'], ['lee', { active: true }])).accounts, [account('sam'), account('lee')], 'whichever it is');
});

test('parseStatus: only github.com\'s accounts, and nothing of a line that only looks like one', () => {
  assert.deepStrictEqual(parseStatus('  ✓ Logged in to github.example.com account lee (keyring)\n  - Active account: true\n').accounts, []);
  assert.deepStrictEqual(parseStatus('  ✓ Logged in to github.com account --user (keyring)\n  - Active account: true\n').accounts, []);
  assert.deepStrictEqual(parseStatus('  - Active account: true\n').accounts, [], 'a flag with no account before it');
});

// before 2.40 gh held one account for a host, said "as", and had no line for the one in use
test('parseStatus: an older gh\'s one account is the one it uses, and that gh is known as one that holds one', () => {
  assert.deepStrictEqual(parseStatus('github.com\n  ✓ Logged in to github.com as lee (oauth_token)\n  ✓ Git operations for github.com configured to use https protocol.\n'),
    { accounts: [account('lee', { active: true })], single: true });
});

test('readAccounts asks gh, with no terminal and no input, and reads what it prints either way', async () => {
  const { spawn, calls } = fakeSpawn();
  const read = readAccounts(spawn);
  assert.deepStrictEqual([calls[0].cmd, calls[0].args], ['gh', STATUS_ARGS]);
  assert.deepStrictEqual(STATUS_ARGS, ['auth', 'status', '--hostname', 'github.com']);
  assert.deepStrictEqual(calls[0].opts.stdio, ['ignore', 'pipe', 'pipe']);
  assert.deepStrictEqual([calls[0].opts.env.GH_PROMPT_DISABLED, calls[0].opts.env.PATH], ['1', process.env.PATH], "in this process's own environment");
  const text = statusText(['lee-acme', { active: true }], ['lee']);
  calls[0].child.out(text.slice(0, 60));   // a name split across two reads
  calls[0].child.out(text.slice(60));
  calls[0].child.exit(0);
  assert.deepStrictEqual(await read, { accounts: [account('lee-acme', { active: true }), account('lee')], single: false });
  // an older gh writes it to its errors, and ends with 1 when a token failed
  const older = readAccounts(spawn);
  calls[1].child.err(statusText(['lee', { active: true, says: 'Failed to log in to' }]));
  calls[1].child.exit(1);
  assert.deepStrictEqual((await older).accounts, [account('lee', { active: true, signedIn: false })]);
});

test('readAccounts: none without gh; not known, and why, when gh doesn\'t answer in time, can\'t be started, or is stopped', async () => {
  const { spawn, calls } = fakeSpawn();
  const none = readAccounts(spawn);
  calls[0].child.fail('ENOENT');
  calls[0].child.exit(-2);
  assert.deepStrictEqual(await none, { accounts: [], single: false });
  assert.deepStrictEqual(await readAccounts(() => { throw new Error('nope'); }), { accounts: null, why: 'nope' });
  calls.length = 0;
  const busy = readAccounts(spawn);
  calls[0].child.fail('EAGAIN');
  calls[0].child.exit(-11);
  assert.deepStrictEqual(await busy, { accounts: null, why: 'spawn gh EAGAIN' });
  calls.length = 0;
  const stopped = readAccounts(spawn);
  calls[0].child.out(statusText(['lee']));   // and no more of them
  calls[0].child.exit(null);
  assert.deepStrictEqual(await stopped, { accounts: null, why: 'gh was stopped' });
  await withTimers(async (timers) => {
    const late = readAccounts(spawn);
    assert.deepStrictEqual(timers.map((t) => [t.ms, t.held]), [[10000, false]], 'ten seconds, which don\'t hold node up');
    assert.strictEqual(calls[1].child.killed, false);
    timers[0].run();
    assert.deepStrictEqual(await late, { accounts: null, why: "gh didn't answer in time" });
    assert.strictEqual(calls[1].child.killed, true, 'gh is stopped');
    // one that answers has no timer left; and another limit may be given
    const read = readAccounts(spawn, { limitMs: 5 });
    calls[2].child.exit(0);
    await read;
    assert.deepStrictEqual([timers[1].ms, timers[1].cleared], [5, true]);
  });
});

// from gh's own file: nothing is asked of GitHub, so it answers offline too, and at once
test('usedAccount: the account gh uses; \'\' with none, or when gh doesn\'t say', async () => {
  const gh = ghWith(['lee-acme', 'lee_acme'], { used: 'lee_acme' });
  assert.strictEqual(await usedAccount(gh.spawn, { env: { HOME: '/h' } }), 'lee_acme');
  assert.deepStrictEqual([gh.calls[0].args, gh.calls[0].opts.env.HOME], [USED_ARGS, '/h']);
  assert.deepStrictEqual(USED_ARGS, ['config', 'get', 'user', '--host', 'github.com']);
  assert.strictEqual(await usedAccount(ghWith().spawn), '');
  for (const says of [[1, 'lee\n'], [0, ''], [0, 'lee\nsam\n'], [0, '--all\n']]) {
    gh.fails['config get'] = says;
    assert.strictEqual(await usedAccount(gh.spawn), '', JSON.stringify(says));
  }
  const { spawn } = fakeSpawn();
  await withTimers(async (timers) => {
    const late = usedAccount(spawn);
    assert.deepStrictEqual(timers.map((t) => [t.ms, t.held]), [[10000, false]]);
    timers[0].run();
    assert.strictEqual(await late, '');
  });
});

test('changeAccount makes an account gh\'s default, or signs it out of gh here; \'\' once done', async () => {
  const gh = ghWith(['lee-acme', 'lee', 'lee_acme']);
  assert.strictEqual(await changeAccount(gh.spawn, 'default', 'lee'), '');
  assert.deepStrictEqual([gh.used, gh.calls.at(-1).args], ['lee', ['auth', 'switch', '--hostname', 'github.com', '--user', 'lee']]);
  assert.strictEqual(await changeAccount(gh.spawn, 'remove', 'lee_acme', { env: { HOME: '/h' } }), '');
  assert.deepStrictEqual([gh.users, gh.calls.at(-1).args], [['lee-acme', 'lee'], ['auth', 'logout', '--hostname', 'github.com', '--user', 'lee_acme']]);
  assert.deepStrictEqual(gh.calls.slice(1).map((c) => c.opts.env.HOME), ['/h', '/h'], 'in the environment it is given');
});

// the list Remove was pressed in may be older than a switch made in a terminal: gh would then use another of its accounts,
// of its own choice
test('changeAccount: an account that is gh\'s default by now isn\'t removed', async () => {
  const gh = ghWith(['lee-acme', 'lee'], { used: 'lee' });
  assert.strictEqual(await changeAccount(gh.spawn, 'remove', 'lee'), "it is gh's default now");
  assert.deepStrictEqual([gh.users, gh.did()], [['lee-acme', 'lee'], ['config get']]);
  // one that gh says nothing of is removed as asked
  gh.fails['config get'] = [1, ''];
  assert.deepStrictEqual([await changeAccount(gh.spawn, 'remove', 'lee'), gh.users], ['', ['lee-acme']]);
});

test('changeAccount that fails gives gh\'s reason, or that it didn\'t answer, or isn\'t there', async () => {
  const { spawn, calls } = fakeSpawn();
  const says = async (text) => { const why = changeAccount(spawn, 'default', 'lee'); calls.at(-1).child.err(text); calls.at(-1).child.exit(1); return why; };
  assert.strictEqual(await says('\x1b[0;31mnot logged in\x1b[0m to github.com account lee\r\n\n'), 'not logged in to github.com account lee');
  // what is wrong, and what to do: gh says them on lines of their own
  assert.strictEqual(await says('The value of the GH_TOKEN environment variable is being used for authentication.\nTo have GitHub CLI manage credentials instead, first clear the value from the environment.\n'),
    'The value of the GH_TOKEN environment variable is being used for authentication. To have GitHub CLI manage credentials instead, first clear the value from the environment.');
  assert.strictEqual(await says('x'.repeat(400)), 'x'.repeat(300));
  assert.strictEqual(await changeAccount(() => { throw new Error('spawn EACCES'); }, 'default', 'lee'), 'spawn EACCES');
  calls.splice(0, calls.length, null);
  const silent = changeAccount(spawn, 'default', 'lee');
  calls[1].child.exit(1);
  assert.strictEqual(await silent, 'gh exited with 1');
  const gone = changeAccount(spawn, 'default', 'lee');
  calls[2].child.fail('ENOENT');
  calls[2].child.exit(-2);
  assert.match(await gone, /^gh isn't installed/);
  await withTimers(async (timers) => {
    const late = changeAccount(spawn, 'default', 'lee');
    assert.deepStrictEqual(timers.map((t) => t.ms), [30000], 'longer than gh gives GitHub to revoke a token, 15 s');
    timers[0].run();
    assert.strictEqual(await late, "gh didn't answer in time");
  });
});

// from 2.106 gh has GitHub revoke the token too, and keeps the account where that fails: offline, or for a token that
// GitHub doesn't know any more, as an account's whose sign-in is dead
test('changeAccount: an account whose token can\'t be revoked is signed out of gh here all the same', async () => {
  const kept = 'failed to revoke GitHub CLI OAuth token: HTTP 404 (Not Found)\nLocal credentials were kept.\n'
    + 'Retry, or log out locally without revoking:\n  gh auth logout --hostname github.com --user lee --no-revoke\n';   // 2.108.0's words
  const args = ['auth', 'logout', '--hostname', 'github.com', '--user', 'lee'];
  const remove = async (...ends) => {
    const gh = ghWith(['lee-acme', 'lee']);
    gh.fails['auth logout'] = () => ends.shift();
    const why = await changeAccount(gh.spawn, 'remove', 'lee', { env: { HOME: '/h' } });
    return [why, gh.calls.filter((c) => c.args[1] === 'logout').map((c) => [c.args, c.opts.env.HOME])];
  };
  assert.deepStrictEqual(await remove([1, kept], [0, 'Logged out\n']), ['', [[args, '/h'], [[...args, '--no-revoke'], '/h']]]);
  assert.deepStrictEqual(await remove([1, kept], [1, 'no keyring\n']), ['no keyring', [[args, '/h'], [[...args, '--no-revoke'], '/h']]], 'nor so: why not, and no third time');
  assert.deepStrictEqual(await remove([1, 'not logged in to github.com account lee\n']), ['not logged in to github.com account lee', [[args, '/h']]], 'another reason isn\'t one to try again for');
  assert.deepStrictEqual(await remove([0, 'Its token was not revoked: --no-revoke\n']), ['', [[args, '/h']]]);
});

test('changeAccount runs nothing for a name that isn\'t a plain one, or for another change', async () => {
  const { spawn, calls } = fakeSpawn();
  for (const login of ['--all', '-u', '', 'lee acme', 'lee;ls', undefined, 7]) assert.strictEqual(await changeAccount(spawn, 'remove', login), 'that is no account of gh', String(login));
  for (const what of ['', 'logout', 'constructor', undefined]) assert.strictEqual(await changeAccount(spawn, what, 'lee'), 'that is no account of gh', String(what));
  assert.deepStrictEqual(calls, []);
});

test('runGh: what gh prints is handed on as it comes, and its child to who may stop it', async () => {
  const { spawn, calls } = fakeSpawn();
  const heard = [];
  let child = null;
  const run = runGh(spawn, ['--version'], { env: { HOME: '/h', GH_PROMPT_DISABLED: '0' }, onText: (text) => heard.push(text), onChild: (c) => { child = c; } });
  assert.strictEqual(child, calls[0].child);
  assert.deepStrictEqual(calls[0].opts.env, { HOME: '/h', GH_PROMPT_DISABLED: '1', GH_BROWSER: 'true' }, 'gh asks nothing and opens nothing itself');
  calls[0].child.out('a');
  calls[0].child.err('b');
  calls[0].child.exit(3);
  assert.deepStrictEqual(await run, { code: 3, output: 'ab', error: null, late: false });
  assert.deepStrictEqual(heard, ['a', 'ab'], 'all of it so far, each time');
});

test('runGh: a gh that prints without end is not kept whole, and one that couldn\'t be started has nothing to read', async () => {
  const { spawn, calls } = fakeSpawn();
  const endless = runGh(spawn, [], {});
  for (const part of ['a'.repeat(65535), 'b', 'c']) calls[0].child.out(part);
  calls[0].child.exit(0);
  assert.strictEqual((await endless).output.replace(/^a+/, ''), 'b');
  // too many processes: node gives a child with no streams
  const child = new EventEmitter(), error = new Error('spawn EMFILE');
  const none = runGh(() => child, [], {});
  child.emit('error', error);
  child.emit('close', -24);
  assert.deepStrictEqual(await none, { code: -24, output: '', error, late: false });
});

// A run that stops before its last test is a failure, not a pass (as githubSignIn.test.js's)
let ended = false;
process.on('exit', (code) => {
  if (ended || code !== 0) return;
  console.error('ghAccounts.test.js stopped before its tests ended');
  process.exitCode = 1;
});

(async () => {
  for (const t of tests) {
    try { await t.fn(); console.log(`ok - ${t.name}`); } catch (err) { console.error(`not ok - ${t.name}`); throw err; }
  }
  ended = true;
  console.log(`ghAccounts.test.js passed (${tests.length})`);
})().catch((err) => { console.error(err); process.exit(1); });
