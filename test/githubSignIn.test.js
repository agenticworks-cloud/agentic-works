'use strict';
// GitHub's sign-in without a terminal (src/githubSignIn.js): gh's device sign-in run with no terminal, its one-time
// code read from its output for the page, gh set back to the account it used, then `gh auth setup-git`. Driven here by a
// fake gh with accounts of its own; nothing runs the real one.
const assert = require('node:assert');
const path = require('node:path');

const { GithubSignIn, parseDevice, signedInText, LOGIN_ARGS, ADD_ARGS, SETUP_GIT_ARGS, DEVICE_URL } = require(path.join(__dirname, '..', 'src', 'githubSignIn'));
const { STATUS_ARGS, USED_ARGS } = require(path.join(__dirname, '..', 'src', 'ghAccounts'));

const tests = [];
const test = (name, fn) => tests.push({ name, fn });

const { fakeSpawn, ghWith, settle, CODE_TEXT, COPIED_TEXT, COPY_FAILED_TEXT, COLOR_TEXT, COPIED_COLOR_TEXT, UNREAD_TEXT, withTimers } = require('./fakeGh');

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

// A sign-in as far as gh's own, which the test then drives (`login`, its child): gh answers all else by itself. `states`:
// the phases it goes through
async function begun(gh, opts) {
  const states = [];
  const s = new GithubSignIn({ spawn: gh.spawn, onUpdate: (st) => states.push(st.phase), ...opts });
  const done = s.run();
  assert.strictEqual(s.state.phase, 'starting');
  await settle();
  return { s, done, states, login: gh.login() };
}
const FAILED = { ok: false, add: false, want: '' }, CANCELLED = { ...FAILED, cancelled: true };

test('signs in: gh login without a terminal, the code shown, then git set up; ok', async () => {
  const gh = ghWith();
  const { s, done, states, login } = await begun(gh);
  const call = gh.calls.at(-1);
  assert.deepStrictEqual([call.cmd, call.args], ['gh', LOGIN_ARGS]);
  assert.deepStrictEqual(LOGIN_ARGS, ['auth', 'login', '--hostname', 'github.com', '--git-protocol', 'https', '--web']);
  assert.deepStrictEqual(call.opts.stdio, ['ignore', 'pipe', 'pipe'], 'no terminal, no input: gh asks nothing');
  assert.strictEqual(call.opts.env.GH_PROMPT_DISABLED, '1');
  assert.strictEqual(s.state.phase, 'starting');
  login.err(CODE_TEXT.slice(0, 20));
  login.err(CODE_TEXT.slice(20));   // the code split across two reads
  assert.strictEqual(s.state.phase, 'code');
  assert.deepStrictEqual(s.state.code, { userCode: 'AB12-CD34', verificationUri: 'https://github.com/login/device' });
  login.err('✓ Authentication complete.\n');
  gh.holds = ['auth setup-git'];
  gh.signsIn('lee');
  await settle();
  assert.deepStrictEqual(s.state, { phase: 'finishing', code: null }, 'the code goes once GitHub has it');
  gh.answers();
  const r = await done;
  assert.deepStrictEqual(r, { ok: true, gitSetUp: true, add: false, want: '', login: 'lee', known: false, before: '', kept: true });
  assert.strictEqual(signedInText(r), '');
  assert.deepStrictEqual([s.state.phase, states], ['done', ['code', 'finishing', 'done']]);
  assert.deepStrictEqual(gh.calls.map((c) => c.args), [STATUS_ARGS, LOGIN_ARGS, USED_ARGS, SETUP_GIT_ARGS], 'no account to go back to');
  assert.deepStrictEqual(SETUP_GIT_ARGS, ['auth', 'setup-git', '--hostname', 'github.com']);
});

// gh 2.106.0 on a Mac (2026-11-28): the page stayed on "Starting GitHub's sign-in…", gh waiting on a code nobody saw
test('gh has copied the code itself, and words its line that way: the page still gets the code', async () => {
  const { s, done, login } = await begun(ghWith());
  login.err(COPIED_TEXT.slice(0, 22));   // … "One-time code (AB12"
  assert.strictEqual(s.state.phase, 'starting');
  login.err(COPIED_TEXT.slice(22));
  assert.strictEqual(s.state.phase, 'code');
  assert.deepStrictEqual(s.state.code, { userCode: 'AB12-CD34', verificationUri: 'https://github.com/login/device' });
  s.cancel();
  assert.deepStrictEqual(await done, CANCELLED);
});

test('signed in but git not set up: still ok, and says so', async () => {
  const gh = ghWith();
  gh.fails['auth setup-git'] = [1, 'no git\n'];
  const { done, login } = await begun(gh);
  login.err(CODE_TEXT);
  gh.signsIn('lee');
  const r = await done;
  assert.deepStrictEqual([r.ok, r.gitSetUp, r.login], [true, false, 'lee']);
  assert.strictEqual(signedInText(r), "Signed in to GitHub, but git isn't set up to use it: run gh auth setup-git in a terminal.");
});

test('gh fails: the reason is gh\'s last line, never the code', async () => {
  const gh = ghWith();
  const { s, done, login } = await begun(gh);
  login.err(CODE_TEXT);
  login.err('error: failed to authenticate via web browser: slow_down\n');
  login.exit(1);
  const r = await done;
  assert.deepStrictEqual(r, { ...FAILED, error: 'GitHub\'s sign-in didn\'t finish: error: failed to authenticate via web browser: slow_down' });
  assert.ok(!r.error.includes('AB12-CD34'));
  assert.deepStrictEqual(s.state, { phase: 'failed', code: null });
  assert.strictEqual(gh.git, 0, 'git is not set up');
});

test('gh fails after a code it copied itself: the reason is still never the code', async () => {
  const { done, login } = await begun(ghWith());
  login.err(COPIED_TEXT);
  login.exit(1);
  assert.deepStrictEqual(await done, { ...FAILED, error: 'GitHub\'s sign-in didn\'t finish (gh exited with 1).' });
});

// gh words the code's line anew one day, as it did in 2.101: gh waits on a code that nobody was shown. The phase says
// so (the page then offers GitHub's page and Cancel), and the sign-in still ends when gh does.
test('gh shows GitHub\'s page but no code that can be read: the phase says so, once, and the sign-in ends when gh does', async () => {
  const gh = ghWith();
  const { s, done, states, login } = await begun(gh);
  login.err(UNREAD_TEXT.slice(0, 40));   // its line for the code, GitHub's page not yet
  assert.strictEqual(s.state.phase, 'starting');
  login.err(UNREAD_TEXT.slice(40));
  assert.deepStrictEqual(s.state, { phase: 'nocode', code: null });
  login.err('✓ Authentication complete.\n');
  assert.deepStrictEqual(states, ['nocode'], 'said once');
  gh.signsIn('lee');
  assert.deepStrictEqual([(await done).ok, gh.git], [true, 1]);
  assert.deepStrictEqual(states, ['nocode', 'finishing', 'done']);
});

test('the code comes after GitHub\'s page: it is still shown', async () => {
  const { s, done, login } = await begun(ghWith());
  login.err('Open this URL to continue in your web browser: https://github.com/login/device\n');
  assert.strictEqual(s.state.phase, 'nocode');
  login.err('! First copy your one-time code: AB12-CD34\n');
  assert.deepStrictEqual(s.state, { phase: 'code', code: { userCode: 'AB12-CD34', verificationUri: 'https://github.com/login/device' } });
  s.cancel();
  assert.deepStrictEqual(await done, CANCELLED);
});

test('gh fails after a code that could not be read: none of its lines is the reason, since any could hold the code', async () => {
  const { s, done, login } = await begun(ghWith());
  login.err(UNREAD_TEXT);
  login.exit(1);
  assert.deepStrictEqual(await done, { ...FAILED, error: 'GitHub\'s sign-in didn\'t finish (gh exited with 1).' });
  assert.strictEqual(s.state.phase, 'failed');
});

test('cancel while gh waits on a code that could not be read: gh is stopped', async () => {
  const { s, done, login } = await begun(ghWith());
  login.err(UNREAD_TEXT);
  assert.strictEqual(s.state.phase, 'nocode');
  s.cancel();
  assert.strictEqual(login.killed, true);
  assert.deepStrictEqual(await done, CANCELLED);
  assert.strictEqual(s.state.phase, 'cancelled');
});

test('gh fails with nothing to say: a plain reason', async () => {
  const { done, login } = await begun(ghWith());
  login.exit(1);
  assert.deepStrictEqual(await done, { ...FAILED, error: 'GitHub\'s sign-in didn\'t finish (gh exited with 1).' });
});

test('no gh: says how to get it', async () => {
  const { spawn, calls } = fakeSpawn();
  const done = new GithubSignIn({ spawn }).run();
  for (const call of [0, 1]) { calls[call].child.fail('ENOENT'); calls[call].child.exit(-2); await settle(); }
  const r = await done;
  assert.strictEqual(r.ok, false);
  assert.match(r.error, /^gh isn't installed.*cli\.github\.com/);
});

test('a gh that can\'t be started is a failure, not an exception, and says why', async () => {
  const nope = () => { throw new Error('nope'); };
  assert.deepStrictEqual(await new GithubSignIn({ spawn: nope }).run(), { ...FAILED, error: "GitHub's sign-in couldn't start: nope. Try again." });
  // or only its sign-in can't
  const gh = ghWith();
  const r = await new GithubSignIn({ spawn: (cmd, args, opts) => (args[1] === 'login' ? nope() : gh.spawn(cmd, args, opts)) }).run();
  assert.deepStrictEqual(r, { ...FAILED, error: "GitHub's sign-in couldn't start: nope" });
});

test('cancel stops gh: cancelled, no error, git not set up', async () => {
  const gh = ghWith();
  const { s, done, login } = await begun(gh);
  login.err(CODE_TEXT);
  s.cancel();
  assert.strictEqual(login.killed, true);
  assert.deepStrictEqual(await done, CANCELLED);
  assert.deepStrictEqual([s.state.phase, gh.git], ['cancelled', 0]);
  s.cancel();   // again, or after the end: nothing
});

test('the code expires: gh is stopped and the step says to try again', async () => {
  const gh = ghWith();
  const { done, login } = await begun(gh, { limitMs: 50 });
  login.err(CODE_TEXT);
  // the code's own timer doesn't hold node up (a real gh would); without this the run ends here, as if all had passed
  const alive = setInterval(() => {}, 1000);
  const r = await done.finally(() => clearInterval(alive));
  assert.strictEqual(login.killed, true);
  assert.deepStrictEqual(r, { ...FAILED, error: 'The code expired before GitHub had it. Try again.' });
});

test('run twice: the same sign-in', async () => {
  const gh = ghWith();
  const { s, done } = await begun(gh);
  assert.strictEqual(s.run(), done);
  assert.deepStrictEqual(gh.did(), ['auth status', 'auth login']);
  s.cancel();
  await done;
});

// ---- gh goes on using the account it used before, whichever GitHub signs in

const SWITCH = (login) => ['auth', 'switch', '--hostname', 'github.com', '--user', login];
const SWITCH_FIRST = 'Switch accounts on github.com first, then try again.';
// one that goes through, GitHub signing `login` in: what came of it
async function through(gh, opts, login) {
  const b = await begun(gh, opts);
  b.login.err(CODE_TEXT);
  assert.strictEqual(b.s.state.phase, 'code');
  gh.signsIn(login);
  const r = await b.done;
  return { r, says: signedInText(r), states: b.states };
}

test('add: another account is added, and gh set back at once to the one it used; git is left as it is', async () => {
  const gh = ghWith(['lee-acme']);
  const { r, says, states } = await through(gh, { add: true }, 'lee');
  assert.deepStrictEqual([gh.used, gh.users, gh.git], ['lee-acme', ['lee-acme', 'lee'], 0]);
  assert.deepStrictEqual(r, { ok: true, gitSetUp: true, add: true, want: '', login: 'lee', known: false, before: 'lee-acme', kept: true });
  assert.strictEqual(says, 'Added lee. gh and git keep using lee-acme.');
  assert.deepStrictEqual(states, ['code', 'finishing', 'done']);
  // who it uses now is asked of gh's own file, not of GitHub, so that nothing slow comes before it is set back; and the
  // protocol git uses is one for all of a host's accounts
  assert.deepStrictEqual(gh.calls.map((c) => c.args), [STATUS_ARGS, ADD_ARGS, USED_ARGS, SWITCH('lee-acme')]);
  assert.deepStrictEqual(ADD_ARGS, ['auth', 'login', '--hostname', 'github.com', '--web']);
});

test('gh can\'t be set back: the account is added all the same, and the words say what to press', async () => {
  const gh = ghWith(['lee-acme']);
  gh.fails['auth switch'] = [1, 'no keyring\n'];
  const { r, says } = await through(gh, { add: true }, 'lee');
  assert.deepStrictEqual([r.ok, r.login, r.before, r.kept, gh.used], [true, 'lee', 'lee-acme', false, 'lee']);
  assert.strictEqual(says, "Added lee, but gh and git couldn't be set back to lee-acme: press Make Default beside lee-acme on the Connections page.");
});

test('GitHub signs in the account gh uses already: nothing to set back, and an add says how to get another', async () => {
  const gh = ghWith(['lee-acme', 'sam']);
  const { r, says } = await through(gh, { add: true }, 'lee-acme');
  assert.deepStrictEqual([r.login, r.known, r.kept, gh.did().includes('auth switch')], ['lee-acme', true, true, false]);
  assert.strictEqual(says, `GitHub signed in lee-acme again, which is here already. ${SWITCH_FIRST}`);
});

// git's setup is that of the account gh uses: a sign-in for another one leaves it as it is
test('another account that is here already, signed in again: gh is set back; an add says it was here, its own Sign In nothing', async () => {
  for (const [opts, words, git] of [
    [{ add: true }, `GitHub signed in lee again, which is here already. ${SWITCH_FIRST}`, 0],
    [{ want: 'lee' }, '', 0],
    [{ want: 'sam' }, `GitHub signed in lee, not sam. ${SWITCH_FIRST}`, 0],
    // asked for no account by name: for the one gh uses
    [{}, `GitHub signed in lee, not lee-acme. ${SWITCH_FIRST}`, 1],
  ]) {
    const gh = ghWith(['lee-acme', 'lee', 'sam'], { refused: ['lee'] });
    const { r, says } = await through(gh, opts, 'lee');
    assert.deepStrictEqual([r.login, r.known, r.kept, gh.used, says, gh.git, gh.calls[1].args], ['lee', true, true, 'lee-acme', words, git, git ? LOGIN_ARGS : ADD_ARGS]);
  }
});

// the company's account has run out, and the browser is at the person's own: gh stays on the company's, and that is said
test('gh\'s account is refused, and GitHub signs in another: gh is not left on it, and the words say who came', async () => {
  const gh = ghWith(['lee-acme'], { refused: ['lee-acme'] });
  const { r, says } = await through(gh, {}, 'lee');
  assert.deepStrictEqual([r.want, r.login, gh.used, says], ['lee-acme', 'lee', 'lee-acme', `GitHub signed in lee, not lee-acme. ${SWITCH_FIRST}`]);
  assert.deepStrictEqual(gh.did().slice(-2), ['auth switch', 'auth setup-git'], 'set back first: what runs gh or git meanwhile is lee-acme');
  const again = await through(gh, {}, 'lee-acme');
  assert.deepStrictEqual([again.r.kept, gh.used, gh.refused, again.says], [true, 'lee-acme', [], '']);
});

test('a first account has none to go back to, and nothing more is said of it, also when it was to be another; git is set up', async () => {
  const gh = ghWith();
  const { r, says } = await through(gh, { add: true }, 'lee');
  assert.deepStrictEqual(r, { ok: true, gitSetUp: true, add: true, want: '', login: 'lee', known: false, before: '', kept: true });
  assert.deepStrictEqual([says, gh.used, gh.git], ['', 'lee', 1]);
  assert.deepStrictEqual(gh.calls[1].args, LOGIN_ARGS);
});

// the promise is that gh goes on using the account it used: held also when who GitHub signed in can't be read
test('gh doesn\'t say which account it uses after the sign-in: it is set back all the same', async () => {
  const gh = ghWith(['lee-acme']);
  gh.fails['config get'] = [1, 'could not find key "user"\n'];
  const { r, says } = await through(gh, { add: true }, 'lee');
  assert.deepStrictEqual(r, { ok: true, gitSetUp: true, add: true, want: '', login: '', known: false, before: 'lee-acme', kept: true });
  assert.deepStrictEqual([gh.used, says], ['lee-acme', 'Signed in. gh and git keep using lee-acme.']);
  // for one by name, no one else is said to have come
  assert.strictEqual((await through(gh, { want: 'lee' }, 'lee')).says, '');
});

// gh lists the account it uses first; nothing here counts on that
test('the account gh uses is found wherever gh lists it', async () => {
  const gh = ghWith(['sam', 'lee-acme'], { used: 'lee-acme' });
  const { r } = await through(gh, { add: true }, 'lee');
  assert.deepStrictEqual([r.login, r.known, r.before, r.kept, gh.used], ['lee', false, 'lee-acme', true, 'lee-acme']);
});

test('gh doesn\'t say which accounts it has: no sign-in is begun, as what to go back to isn\'t known', async () => {
  const { spawn, calls } = fakeSpawn();
  const s = new GithubSignIn({ spawn });
  const r = await withTimers((timers) => { const done = s.run(); timers[0].run(); return done; });
  assert.deepStrictEqual(r, { ...FAILED, error: "GitHub's sign-in couldn't start: gh didn't answer in time. Try again." });
  assert.deepStrictEqual([calls.length, calls[0].child.killed, s.state.phase], [1, true, 'failed']);
  // too many processes just now: another time it might start
  const busy = new GithubSignIn({ spawn, add: true }).run();
  calls[1].child.fail('EAGAIN');
  calls[1].child.exit(-11);
  assert.deepStrictEqual(await busy, { ok: false, add: true, want: '', error: "GitHub's sign-in couldn't start: spawn gh EAGAIN. Try again." });
  assert.strictEqual(calls.length, 2);
});

// before 2.40 gh held one account, and a second sign-in took the first one's place
test('add: a gh that holds one account only, and has one: no sign-in is begun, and the words say what to do', async () => {
  const old = (login) => { const gh = ghWith([login]); gh.fails['auth status'] = [0, `github.com\n  ✓ Logged in to github.com as ${login} (oauth_token)\n`]; return gh; };
  const gh = old('lee-acme');
  const s = new GithubSignIn({ spawn: gh.spawn, add: true });
  assert.deepStrictEqual(await s.run(), { ok: false, add: true, want: '', error: 'This gh holds one account only, and has lee-acme. Update gh to 2.40 or later, then try again.' });
  assert.deepStrictEqual([gh.calls.length, s.state.phase], [1, 'failed']);
  // its one account may sign in again. There is no switching back in such a gh, also when GitHub signs in another one,
  // which has taken the first one's place
  for (const [login, words] of [['lee-acme', ''], ['lee', `GitHub signed in lee, not lee-acme. ${SWITCH_FIRST}`]]) {
    const one = old('lee-acme'), { r, says } = await through(one, { want: 'lee-acme' }, login);
    assert.deepStrictEqual(r, { ok: true, gitSetUp: true, add: false, want: 'lee-acme', login, known: login === 'lee-acme', before: '', kept: true });
    assert.deepStrictEqual([says, one.did().includes('auth switch'), one.git], [words, false, 1]);
  }
});

test('a sign-in that fails sets nothing back, and says why as any does', async () => {
  const gh = ghWith(['lee-acme']);
  const { done, login } = await begun(gh, { add: true });
  login.err('error: access_denied\n');
  login.exit(1);
  assert.deepStrictEqual(await done, { ok: false, add: true, want: '', error: "GitHub's sign-in didn't finish: error: access_denied" });
  assert.deepStrictEqual(gh.did(), ['auth status', 'auth login']);
});

// ---- stopped just as gh has the account: it is there, and gh uses it, so it is put right as after any sign-in

test('Cancel, or the end of the code\'s life, comes as gh gets the account: it is added, gh is set back, and that is said', async () => {
  for (const [when, stop] of [
    ['gh is stopped once it has it', (gh, { s }) => { gh.gets('lee'); s.cancel(); }],
    ['gh ends first', (gh, { s }) => { gh.signsIn('lee'); s.cancel(); }],
    ['gh ends all the same', (gh, { s }) => { s.cancel(); gh.signsIn('lee'); }],
    ['gh ends badly after it', (gh, { login }) => { gh.gets('lee'); login.err('error: no clipboard\n'); login.exit(1); }],
  ]) {
    const gh = ghWith(['lee-acme']);
    const b = await begun(gh, { add: true });
    b.login.err(CODE_TEXT);
    stop(gh, b);
    const r = await b.done;
    assert.deepStrictEqual([r.ok, r.cancelled, signedInText(r), gh.used], [true, undefined, 'Added lee. gh and git keep using lee-acme.', 'lee-acme'], when);
    assert.deepStrictEqual(b.states, ['code', 'finishing', 'done'], `${when}: the code goes from the page while gh is set back`);
  }
  // the first account of all, whose code ran out in that moment
  const gh = ghWith();
  const r = await withTimers(async (timers) => {
    const { done, login } = await begun(gh);
    login.err(CODE_TEXT);
    gh.gets('lee');
    timers.at(-1).run();
    return done;
  });
  assert.deepStrictEqual([r.ok, r.login, gh.git], [true, 'lee', 1]);
});

test('stopped before gh has the account: nothing is set back, and it is cancelled', async () => {
  const gh = ghWith(['lee-acme', 'lee']);
  const { s, done, login } = await begun(gh, { want: 'lee' });
  login.err(CODE_TEXT);
  s.cancel();
  assert.deepStrictEqual(await done, { ok: false, add: false, want: 'lee', cancelled: true });
  assert.deepStrictEqual([gh.did(), gh.used, s.state.phase], [['auth status', 'auth login', 'config get'], 'lee-acme', 'cancelled']);
  // nor when gh doesn't say which it uses
  const silent = ghWith(['lee-acme']);
  silent.fails['config get'] = [1, ''];
  const b = await begun(silent, { add: true });
  b.login.err(CODE_TEXT);
  b.s.cancel();
  assert.strictEqual((await b.done).cancelled, true);
});

// with a token in the environment gh signs nobody in, and lists that token's account as the one it uses
test('gh ends before it has shown a code: it has no new account, whichever it says it uses', async () => {
  const gh = ghWith(['lee-acme', 'lee'], { used: 'lee' });
  const { done, login } = await begun(gh);
  gh.used = 'lee-acme';
  login.err('To have GitHub CLI store credentials instead, first clear the value from the environment.\n');
  login.exit(1);
  assert.deepStrictEqual(await done, { ...FAILED, error: "GitHub's sign-in didn't finish: To have GitHub CLI store credentials instead, first clear the value from the environment." });
});

test('cancel while gh\'s accounts are read: gh is stopped, and no sign-in is begun', async () => {
  const gh = ghWith(['lee-acme']);
  const s = new GithubSignIn({ spawn: gh.spawn, add: true });
  const done = s.run();
  s.cancel();
  assert.strictEqual(gh.calls[0].child.killed, true);
  assert.deepStrictEqual(await done, { ok: false, add: true, want: '', cancelled: true });
  assert.deepStrictEqual([gh.calls.length, s.state.phase], [1, 'cancelled']);
});

test('cancelled before it has begun (one that waits on another, or on a change of gh\'s accounts): gh isn\'t run', async () => {
  const { spawn, calls } = fakeSpawn();
  const s = new GithubSignIn({ spawn });
  s.cancel();
  assert.deepStrictEqual([await s.run(), calls.length, s.state.phase], [CANCELLED, 0, 'cancelled']);
});

// GitHub has the code, and the account is in gh: a cancel now (the window closing) would leave gh on the new account
test('cancel once GitHub has the code: too late, and gh is still set back and git set up', async () => {
  for (const when of ['auth switch', 'auth setup-git', '']) {
    const gh = ghWith(['lee-acme', 'lee']);
    const { s, done, login } = await begun(gh);
    login.err(CODE_TEXT);
    gh.holds = [when];
    gh.signsIn('lee');
    await settle();
    assert.strictEqual(s.state.phase, when ? 'finishing' : 'done');
    s.cancel();
    gh.answers();
    const r = await done;
    assert.deepStrictEqual([r.ok, r.gitSetUp, r.kept, gh.used, gh.git, gh.calls.some((c) => c.child.killed)], [true, true, true, 'lee-acme', 1, false], when);
  }
});

test('signedInText: gh not set back is what is said, whoever signed in, and first who was added; an account that isn\'t known is named nowhere', () => {
  const r = { gitSetUp: true, add: false, want: '', login: 'lee', known: true, before: 'lee-acme', kept: false };
  const back = "gh and git couldn't be set back to lee-acme: press Make Default beside lee-acme on the Connections page.";
  for (const over of [{ add: true }, { want: 'lee' }, { add: true, login: '', known: false }]) assert.strictEqual(signedInText({ ...r, ...over }), back);
  assert.strictEqual(signedInText({ ...r, want: 'sam', known: false }), `Added lee, but ${back}`, 'by mistake, at its own Sign In');
  assert.strictEqual(signedInText({ ...r, want: 'lee', login: '', known: false, kept: true }), '');
});

// Get started's words: its step has nothing to press for it, and the one added may be the company's, after a person's own
test('signedInText with change: of an account that was added it says how to have gh use it, and of nothing else', () => {
  const r = { gitSetUp: true, add: true, want: '', login: 'lee', known: false, before: 'lee-acme', kept: true };
  const both = (over) => [signedInText({ ...r, ...over }, { change: true }), signedInText({ ...r, ...over })];
  const added = 'Added lee. gh and git keep using lee-acme.';
  assert.deepStrictEqual(both({}), [`${added} To have them use lee, press Make Default beside it on the Connections page.`, added]);
  for (const over of [{ login: '' }, { before: '' }, { known: true }, { kept: false }, { gitSetUp: false }, { add: false, want: 'sam' }, { add: false, want: 'lee', known: true }]) {
    const [says, plain] = both(over);
    assert.strictEqual(says, plain);
  }
  assert.strictEqual(both({ login: '' })[0], 'Signed in. gh and git keep using lee-acme.');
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
