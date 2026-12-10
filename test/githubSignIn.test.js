'use strict';
// GitHub's sign-in without a terminal (src/githubSignIn.js): gh's device sign-in run with no terminal, its one-time
// code read from its output for the page, then `gh auth setup-git`. Driven here by a fake gh; nothing runs the real one.
const assert = require('node:assert');
const path = require('node:path');

const { GithubSignIn, parseDevice, LOGIN_ARGS, SETUP_GIT_ARGS, DEVICE_URL } = require(path.join(__dirname, '..', 'src', 'githubSignIn'));

const tests = [];
const test = (name, fn) => tests.push({ name, fn });
const tick = () => new Promise((r) => setImmediate(r));

const { fakeSpawn, CODE_TEXT, COPIED_TEXT, COPY_FAILED_TEXT, COLOR_TEXT, COPIED_COLOR_TEXT, UNREAD_TEXT } = require('./fakeGh');

test('parseDevice reads the code and the page; none without a code; the page defaults to GitHub\'s', () => {
  assert.deepStrictEqual(parseDevice(CODE_TEXT), { userCode: 'AB12-CD34', verificationUri: 'https://github.com/login/device' });
  assert.deepStrictEqual(parseDevice('! First copy your one-time code: AB12-CD34\n'), { userCode: 'AB12-CD34', verificationUri: DEVICE_URL });
  assert.strictEqual(parseDevice('Open this URL: https://github.com/login/device'), null);
  assert.strictEqual(parseDevice(''), null);
  // a page that isn't GitHub's device page is not taken
  assert.deepStrictEqual(parseDevice('one-time code: AB12-CD34\nhttps://evil.example.com/login/device\n').verificationUri, DEVICE_URL);
});

test('parseDevice reads the code however gh words its line', () => {
  const code = { userCode: 'AB12-CD34', verificationUri: 'https://github.com/login/device' };
  assert.deepStrictEqual(parseDevice(COPIED_TEXT), code, 'gh copied the code itself');
  assert.deepStrictEqual(parseDevice(COPY_FAILED_TEXT), code, 'gh tried to copy it and could not');
  assert.deepStrictEqual(parseDevice(COLOR_TEXT), code, 'color forced on');
  assert.deepStrictEqual(parseDevice(COPIED_COLOR_TEXT), code, 'copied by gh, color forced on');
  // a line about the code with no code on it is not one
  assert.strictEqual(parseDevice('! Failed to copy one-time code to clipboard\n  exit status 127\n'), null);
});

// Copy code & open would put the wrong code on the clipboard, over the right one gh may have copied
test('parseDevice never cuts a code of another shape down to GitHub\'s: such a code is one it can\'t read', () => {
  assert.strictEqual(parseDevice('! First copy your one-time code: AB12-CD34-EF56\n'), null, 'a third part');
  assert.strictEqual(parseDevice('! First copy your one-time code: XAB12-CD34\n'), null, 'a longer first part');
  assert.strictEqual(parseDevice('! One-time code (AB12-CD345) copied to clipboard\n'), null, 'a longer second part');
});

test('signs in: gh login without a terminal, the code shown, then git set up; ok', async () => {
  const { spawn, calls } = fakeSpawn();
  const states = [];
  const s = new GithubSignIn({ spawn, onUpdate: (st) => states.push(st.phase) });
  const done = s.run();
  assert.strictEqual(calls.length, 1);
  assert.strictEqual(calls[0].cmd, 'gh');
  assert.deepStrictEqual(calls[0].args, LOGIN_ARGS);
  assert.deepStrictEqual(LOGIN_ARGS, ['auth', 'login', '--hostname', 'github.com', '--git-protocol', 'https', '--web']);
  assert.deepStrictEqual(calls[0].opts.stdio, ['ignore', 'pipe', 'pipe'], 'no terminal, no input: gh asks nothing');
  assert.strictEqual(calls[0].opts.env.GH_PROMPT_DISABLED, '1');
  assert.strictEqual(s.state.phase, 'starting');
  calls[0].child.err(CODE_TEXT.slice(0, 20));
  calls[0].child.err(CODE_TEXT.slice(20));   // the code split across two reads
  assert.strictEqual(s.state.phase, 'code');
  assert.deepStrictEqual(s.state.code, { userCode: 'AB12-CD34', verificationUri: 'https://github.com/login/device' });
  calls[0].child.err('✓ Authentication complete.\n');
  calls[0].child.exit(0);
  await tick();
  assert.strictEqual(s.state.phase, 'finishing');
  assert.strictEqual(s.state.code, null, 'the code goes once GitHub has it');
  assert.deepStrictEqual(calls[1].args, SETUP_GIT_ARGS);
  assert.deepStrictEqual(SETUP_GIT_ARGS, ['auth', 'setup-git', '--hostname', 'github.com']);
  calls[1].child.exit(0);
  assert.deepStrictEqual(await done, { ok: true, gitSetUp: true });
  assert.strictEqual(s.state.phase, 'done');
  assert.deepStrictEqual(states, ['code', 'finishing', 'done']);
});

// gh 2.106.0 on a Mac (2026-11-28): the page stayed on "Starting GitHub's sign-in…", gh waiting on a code nobody saw
test('gh has copied the code itself, and words its line that way: the page still gets the code', async () => {
  const { spawn, calls } = fakeSpawn();
  const s = new GithubSignIn({ spawn });
  const done = s.run();
  calls[0].child.err(COPIED_TEXT.slice(0, 22));   // … "One-time code (AB12"
  assert.strictEqual(s.state.phase, 'starting');
  calls[0].child.err(COPIED_TEXT.slice(22));
  assert.strictEqual(s.state.phase, 'code');
  assert.deepStrictEqual(s.state.code, { userCode: 'AB12-CD34', verificationUri: 'https://github.com/login/device' });
  s.cancel();
  assert.deepStrictEqual(await done, { ok: false, cancelled: true });
});

test('signed in but git not set up: still ok, and says so', async () => {
  const { spawn, calls } = fakeSpawn();
  const s = new GithubSignIn({ spawn });
  const done = s.run();
  calls[0].child.err(CODE_TEXT);
  calls[0].child.exit(0);
  await tick();
  calls[1].child.exit(1);
  assert.deepStrictEqual(await done, { ok: true, gitSetUp: false });
});

test('gh fails: the reason is gh\'s last line, never the code', async () => {
  const { spawn, calls } = fakeSpawn();
  const s = new GithubSignIn({ spawn });
  const done = s.run();
  calls[0].child.err(CODE_TEXT);
  calls[0].child.err('error: failed to authenticate via web browser: slow_down\n');
  calls[0].child.exit(1);
  const r = await done;
  assert.strictEqual(r.ok, false);
  assert.strictEqual(r.error, 'GitHub\'s sign-in didn\'t finish: error: failed to authenticate via web browser: slow_down');
  assert.ok(!r.error.includes('AB12-CD34'));
  assert.strictEqual(s.state.phase, 'failed');
  assert.strictEqual(s.state.code, null);
  assert.strictEqual(calls.length, 1, 'git is not set up');
});

test('gh fails after a code it copied itself: the reason is still never the code', async () => {
  const { spawn, calls } = fakeSpawn();
  const done = new GithubSignIn({ spawn }).run();
  calls[0].child.err(COPIED_TEXT);
  calls[0].child.exit(1);
  assert.deepStrictEqual(await done, { ok: false, error: 'GitHub\'s sign-in didn\'t finish (gh exited with 1).' });
});

// gh words the code's line anew one day, as it did in 2.101: gh waits on a code that nobody was shown. The phase says
// so (the page then offers GitHub's page and Cancel), and the sign-in still ends when gh does.
test('gh shows GitHub\'s page but no code that can be read: the phase says so, once, and the sign-in ends when gh does', async () => {
  const { spawn, calls } = fakeSpawn();
  const states = [];
  const s = new GithubSignIn({ spawn, onUpdate: (st) => states.push(st.phase) });
  const done = s.run();
  calls[0].child.err(UNREAD_TEXT.slice(0, 40));   // its line for the code, GitHub's page not yet
  assert.strictEqual(s.state.phase, 'starting');
  calls[0].child.err(UNREAD_TEXT.slice(40));
  assert.deepStrictEqual(s.state, { phase: 'nocode', code: null });
  calls[0].child.err('✓ Authentication complete.\n');
  assert.deepStrictEqual(states, ['nocode'], 'said once');
  calls[0].child.exit(0);
  await tick();
  assert.deepStrictEqual(calls[1].args, SETUP_GIT_ARGS);
  calls[1].child.exit(0);
  assert.deepStrictEqual(await done, { ok: true, gitSetUp: true });
  assert.deepStrictEqual(states, ['nocode', 'finishing', 'done']);
});

test('the code comes after GitHub\'s page: it is still shown', async () => {
  const { spawn, calls } = fakeSpawn();
  const s = new GithubSignIn({ spawn });
  const done = s.run();
  calls[0].child.err('Open this URL to continue in your web browser: https://github.com/login/device\n');
  assert.strictEqual(s.state.phase, 'nocode');
  calls[0].child.err('! First copy your one-time code: AB12-CD34\n');
  assert.deepStrictEqual(s.state, { phase: 'code', code: { userCode: 'AB12-CD34', verificationUri: 'https://github.com/login/device' } });
  s.cancel();
  assert.deepStrictEqual(await done, { ok: false, cancelled: true });
});

test('gh fails after a code that could not be read: none of its lines is the reason, since any could hold the code', async () => {
  const { spawn, calls } = fakeSpawn();
  const s = new GithubSignIn({ spawn });
  const done = s.run();
  calls[0].child.err(UNREAD_TEXT);
  calls[0].child.exit(1);
  assert.deepStrictEqual(await done, { ok: false, error: 'GitHub\'s sign-in didn\'t finish (gh exited with 1).' });
  assert.strictEqual(s.state.phase, 'failed');
});

test('cancel while gh waits on a code that could not be read: gh is stopped', async () => {
  const { spawn, calls } = fakeSpawn();
  const s = new GithubSignIn({ spawn });
  const done = s.run();
  calls[0].child.err(UNREAD_TEXT);
  assert.strictEqual(s.state.phase, 'nocode');
  s.cancel();
  assert.strictEqual(calls[0].child.killed, true);
  assert.deepStrictEqual(await done, { ok: false, cancelled: true });
  assert.strictEqual(s.state.phase, 'cancelled');
});

test('gh fails with nothing to say: a plain reason', async () => {
  const { spawn, calls } = fakeSpawn();
  const done = new GithubSignIn({ spawn }).run();
  calls[0].child.exit(1);
  assert.deepStrictEqual(await done, { ok: false, error: 'GitHub\'s sign-in didn\'t finish (gh exited with 1).' });
});

test('no gh: says how to get it', async () => {
  const { spawn, calls } = fakeSpawn();
  const done = new GithubSignIn({ spawn }).run();
  calls[0].child.fail('ENOENT');
  calls[0].child.exit(-2);
  const r = await done;
  assert.strictEqual(r.ok, false);
  assert.match(r.error, /gh isn't installed.*cli\.github\.com/);
});

test('a spawn that throws is a failure, not an exception', async () => {
  const r = await new GithubSignIn({ spawn: () => { throw new Error('nope'); } }).run();
  assert.deepStrictEqual([r.ok, r.error], [false, 'GitHub\'s sign-in couldn\'t start: nope']);
});

test('cancel stops gh: cancelled, no error, git not set up', async () => {
  const { spawn, calls } = fakeSpawn();
  const s = new GithubSignIn({ spawn });
  const done = s.run();
  calls[0].child.err(CODE_TEXT);
  s.cancel();
  assert.strictEqual(calls[0].child.killed, true);
  assert.deepStrictEqual(await done, { ok: false, cancelled: true });
  assert.strictEqual(s.state.phase, 'cancelled');
  assert.strictEqual(calls.length, 1);
  s.cancel();   // again, or after the end: nothing
});

test('the code expires: gh is stopped and the step says to try again', async () => {
  const { spawn, calls } = fakeSpawn();
  const s = new GithubSignIn({ spawn, limitMs: 20 });
  const done = s.run();
  calls[0].child.err(CODE_TEXT);
  // the code's own timer doesn't hold node up (a real gh would); without this the run ends here, as if all had passed
  const alive = setInterval(() => {}, 1000);
  const r = await done.finally(() => clearInterval(alive));
  assert.strictEqual(calls[0].child.killed, true);
  assert.deepStrictEqual(r, { ok: false, error: 'The code expired before GitHub had it. Try again.' });
});

test('run twice: the same sign-in', async () => {
  const { spawn, calls } = fakeSpawn();
  const s = new GithubSignIn({ spawn });
  const a = s.run();
  assert.strictEqual(s.run(), a);
  assert.strictEqual(calls.length, 1);
  s.cancel();
  await a;
});

// A run that stops before its last test is a failure, not a pass: node ends with 0 once nothing is left to wait on,
// whatever a test is still waiting for (to 1.1.13 this file ended that way at the expiry test, two tests short).
let ended = false;
process.on('exit', (code) => {
  if (ended || code !== 0) return;
  console.error('githubSignIn.test.js stopped before its tests ended');
  process.exitCode = 1;
});

(async () => {
  for (const t of tests) {
    try { await t.fn(); console.log(`ok - ${t.name}`); } catch (err) { console.error(`not ok - ${t.name}`); throw err; }
  }
  ended = true;
  console.log(`githubSignIn.test.js passed (${tests.length})`);
})().catch((err) => { console.error(err); process.exit(1); });
