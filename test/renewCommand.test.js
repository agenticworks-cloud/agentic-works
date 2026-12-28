'use strict';
require('./ownTemp');   // what this file makes in the temp folder goes as it ends
// The company's command that renews a kept sign-in (src/renewCommand.js, note 140), run for real against a fake one
// (test/fixtures/fakeRenewCommand.js).
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { renewWith } = require('../src/renewCommand');

const FAKE = path.join(__dirname, 'fixtures', 'fakeRenewCommand.js');
const fake = (...a) => [process.execPath, FAKE, ...a];
const S = { access_token: 'access-1', refresh_token: 'long-1', expires_at: 1000, cloud_id: 'c' };
const WHOLE = { access_token: 'access-2', refresh_token: 'long-2', expires_at: 2000000000 };
const NO_END = { access_token: 'access-2', refresh_token: 'long-2' };
const NOT_WHOLE = { how: 'broken', why: "its answer isn't a whole sign-in" };
const printing = (value, code = 0) => renewWith(fake('print', typeof value === 'string' ? value : JSON.stringify(value), String(code)), S);
const dir = () => fs.mkdtempSync(path.join(os.tmpdir(), 'renew-'));

test('it gets the whole sign-in on its stdin and nowhere else, in the home folder', async () => {
  const before = { home: process.env.HOME, profile: process.env.USERPROFILE };
  process.env.HOME = process.env.USERPROFILE = dir();
  try {
    const signIn = { ...S, kept_by: { app: 'Acme Works', id: 'i1' } };
    const given = structuredClone(signIn);
    const r = await renewWith(fake('echo'), signIn, { env: { ...process.env, ACME_URL: 'https://acme.example' } });
    assert.deepStrictEqual(r, {
      how: 'renewed',
      signIn: { ...WHOLE, got: JSON.stringify(given) + '\n', held: false, folder: fs.realpathSync(os.homedir()), url: 'https://acme.example' },
    });
    assert.deepStrictEqual(signIn, given, 'the sign-in it was given is as it was');
  } finally {
    for (const [k, v] of [['HOME', before.home], ['USERPROFILE', before.profile]]) {
      if (v === undefined) delete process.env[k]; else process.env[k] = v;
    }
  }
});

test("the window's environment is the command's when none is given", async () => {
  process.env.ACME_URL = 'https://window.example';
  try {
    const r = await renewWith(fake('echo'), S);
    assert.strictEqual(r.signIn.url, 'https://window.example');
  } finally { delete process.env.ACME_URL; }
});

test("a whole sign-in's end may be the token's own, or have passed", async () => {
  const jwt = 'h.' + Buffer.from(JSON.stringify({ exp: 2000000000 })).toString('base64url') + '.s';
  const own = { access_token: jwt, refresh_token: 'long-2' };
  assert.deepStrictEqual(await printing(own), { how: 'renewed', signIn: own });
  const ended = { ...WHOLE, expires_at: 1 };
  assert.deepStrictEqual(await printing(`\n  ${JSON.stringify(ended)}\n`), { how: 'renewed', signIn: ended });
});

test('its exit code says how it went', async () => {
  // 2 and 3 say so whatever was printed
  assert.deepStrictEqual(await printing(WHOLE, 2), { how: 'refused' });
  assert.deepStrictEqual(await printing(WHOLE, 3), { how: 'unreachable', why: "it can't reach the service" });
  assert.deepStrictEqual(await printing('', 1), { how: 'broken', why: 'exit code 1' });
  assert.deepStrictEqual(await printing({ ...WHOLE, refresh_token: '' }, 4), { how: 'broken', why: 'exit code 4' });
});

test('a sign-in printed all the same is never dropped', async () => {
  const kept = { kept_by: { app: 'Acme Works', id: 'i1' } };
  assert.deepStrictEqual(await printing({ ...WHOLE, ...kept }, 1), { how: 'broken', why: 'exit code 1', signIn: WHOLE });
  assert.deepStrictEqual(await printing(NO_END, 4), { how: 'broken', why: 'exit code 4', signIn: NO_END });
  assert.deepStrictEqual(await printing({ ...NO_END, ...kept }), { ...NOT_WHOLE, signIn: NO_END });
});

test('words beside the JSON cost no sign-in', async () => {
  const json = JSON.stringify(WHOLE, null, 2);
  for (const text of [`Renewing for Acme.\n${json}`, `${json}\nDone.\n`, `[${json}]`]) {
    assert.deepStrictEqual(await printing(text), { how: 'renewed', signIn: WHOLE }, text);
  }
});

test('it never rejects', async (t) => {
  t.mock.method(os, 'homedir', () => { throw new Error('long-1'); });
  assert.deepStrictEqual(await renewWith(fake('print', JSON.stringify(WHOLE)), S), { how: 'broken', why: "it can't be started" });
});

test('nothing it says is repeated', async () => {
  assert.deepStrictEqual(await renewWith(fake('say'), S), { how: 'broken', why: 'exit code 1' });
});

test('an answer that is no whole sign-in', async () => {
  const bad = [
    '', 'long-1 is no JSON', 'null', '"access-2"', '{long-1}', 'long-1}', '{"access_token":"access-2"',
    { ...WHOLE, access_token: undefined }, { ...WHOLE, access_token: '' }, { ...WHOLE, access_token: 7 },
    { ...WHOLE, refresh_token: undefined }, { ...WHOLE, refresh_token: '' }, { ...WHOLE, refresh_token: 7 },
  ];
  for (const value of bad) assert.deepStrictEqual(await printing(value), NOT_WHOLE, JSON.stringify(value));
});

test("a command that isn't there, or that can't be started", async () => {
  const missing = path.join(dir(), 'acme-renew');
  assert.deepStrictEqual(await renewWith([missing], S), { how: 'broken', why: "it isn't there" });
  const file = path.join(dir(), 'acme-renew');
  fs.writeFileSync(file, 'not a program\n', { mode: 0o600 });
  assert.deepStrictEqual(await renewWith([file], S), { how: 'broken', why: "it can't be started" });
});

test('a command ended by a signal', { skip: process.platform === 'win32' }, async () => {
  assert.deepStrictEqual(await renewWith(fake('signal'), S), { how: 'unreachable', why: 'it was stopped' });
});

// The time limit is the runner's timer, here the test's own clock's: the command has all the time it needs to start,
// and then none is left.
const realTimeout = setTimeout;
const pause = () => new Promise((r) => realTimeout(r, 10));
const until = async (ok, what) => {
  for (let i = 0; i < 1000 && !ok(); i++) await pause();
  assert(ok(), what);
};
const pidIn = (file) => Number(fs.readFileSync(file, 'utf8'));
const alive = (file) => { try { process.kill(pidIn(file), 0); return true; } catch (e) { if (e.code === 'ESRCH') return false; throw e; } };
const gone = async (files) => { for (const f of files) await until(() => !alive(f), `${path.basename(f)} is gone`); };
const posix = { skip: process.platform === 'win32' };

/** Runs `body` with a mocked setTimeout, and ends whatever wrote its process number into the folder. */
async function onOwnClock(t, names, body) {
  const folder = dir();
  const files = names.map((n) => path.join(folder, `${n}.pid`));
  const started = () => until(() => files.every((f) => fs.existsSync(f)), 'all have started');
  t.mock.timers.enable({ apis: ['setTimeout'] });
  try {
    await body({ folder, files, started });
  } finally {
    for (const f of files) { try { process.kill(pidIn(f), 'SIGKILL'); } catch (_) { /* gone */ } }
  }
}

/** A renewal, and its answer once there is one. */
const asked = (argv, o) => {
  const run = { answer: null };
  renewWith(argv, S, o).then((r) => { run.answer = r; });
  return run;
};

for (const [timeoutMs, why] of [[undefined, 'no answer in 60 s'], [1600, 'no answer in 2 s']]) {
  test(`no answer in ${timeoutMs || 'the default 60000'} ms: the command and what it started are stopped`, posix, (t) => onOwnClock(t, ['command', 'child'], async ({ folder, files, started }) => {
    const run = asked(fake('hang', folder), timeoutMs === undefined ? {} : { timeoutMs });
    await started();
    t.mock.timers.tick((timeoutMs || 60000) - 1);
    await pause();
    assert(files.every(alive), 'both still run just before the limit');
    t.mock.timers.tick(1);
    await until(() => run.answer !== null, 'it is answered');
    assert.deepStrictEqual(run.answer, { how: 'unreachable', why });
    await gone(files);
  }));
}

test("a command that doesn't end when asked to is forced to, with what it started", posix, (t) => onOwnClock(t, ['command', 'child'], async ({ folder, files, started }) => {
  const run = asked(fake('deaf', folder));
  await started();
  t.mock.timers.tick(60000);
  await pause();
  t.mock.timers.tick(1999);
  await pause();
  assert(files.every(alive) && run.answer === null, 'both have 2 s to end by themselves');
  t.mock.timers.tick(1);
  await until(() => run.answer !== null, 'it is answered');
  assert.deepStrictEqual(run.answer, { how: 'unreachable', why: 'no answer in 60 s' });
  await gone(files);
}));

test("what a command leaves behind is forced to end too", posix, (t) => onOwnClock(t, ['child'], async ({ folder, files }) => {
  const run = asked(fake('leave', folder));
  await until(() => run.answer !== null, 'it is answered');
  assert.strictEqual(run.answer.how, 'renewed');
  assert(files.every(alive), 'it has 2 s to end by itself');
  t.mock.timers.tick(2000);
  await gone(files);
}));

test("a whole sign-in printed by a command that then doesn't end in time counts", posix, async (t) => {
  for (const [printed, answer] of [
    [WHOLE, { how: 'renewed', signIn: WHOLE }],
    [NO_END, { ...NOT_WHOLE, signIn: NO_END }],
  ]) {
    await onOwnClock(t, ['command'], async ({ folder, started }) => {
      const run = asked(fake('stay', JSON.stringify(printed), folder));
      await started();
      t.mock.timers.tick(60000);
      await until(() => run.answer !== null, 'it is answered');
      assert.deepStrictEqual(run.answer, answer);
    });
    t.mock.timers.reset();
  }
});

test('and one printed by a command that a signal then ends', posix, async () => {
  assert.deepStrictEqual(await renewWith(fake('killed', JSON.stringify(WHOLE)), S), { how: 'renewed', signIn: WHOLE });
  assert.deepStrictEqual(await renewWith(fake('killed', JSON.stringify(NO_END)), S), { ...NOT_WHOLE, signIn: NO_END });
});

test('a command may close its stdin without reading the sign-in', async () => {
  // more than a pipe holds, so that the writing is sure to fail
  const r = await renewWith(fake('unread'), { ...S, pad: 'x'.repeat(4 * 1024 * 1024) });
  assert.deepStrictEqual(r, { how: 'renewed', signIn: WHOLE });
});

test('a sign-in may be 500 KB, and an answer of 2 MB is none', async () => {
  const r = await renewWith(fake('big', String(500 * 1024)), S);
  assert.strictEqual(r.how, 'renewed');
  assert.strictEqual(r.signIn.pad.length, 500 * 1024);
  assert.deepStrictEqual(await renewWith(fake('big', String(2 * 1024 * 1024)), S), NOT_WHOLE);
});
