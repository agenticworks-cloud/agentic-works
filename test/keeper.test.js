'use strict';
require('./ownTemp');   // what this file makes in the temp folder goes as it ends
// The keeper of a company's sign-ins (src/keeper.js, note 140): what it does with a file, VS Code's storage and the
// company's command in each case. All around it is made up (test/fixtures/keeperRig.js). What it goes by is tried in
// keeperRules.test.js.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const { fileKey, keptForm, refusedForm, signedOutForm } = require('../src/keptFile');
const { nextTry } = require('../src/keeperRules');
const { createRig, said, APP, ID, COMMAND_MS } = require('./fixtures/keeperRig');

const MINUTE = 60e3;
const NOW = 1_800_000_000_000;   // when a rig's clock starts
const mode = (f) => fs.statSync(f).mode & 0o777;

// --- taking over

const keptOf = (signIn, id = ID) => keptForm(signIn, { app: APP, id });
const LASTS = { state: 'lasts', kept: ['Jira'], notKept: [] };
const notKept = (why) => ({ state: 'lasts', kept: [], notKept: [{ name: 'Jira', why }] });
/** The file, the entry and the record. */
const three = (rig, name) => [rig.read(name), rig.entry(name), rig.record(name)];

/** The new file while the keeper writes jira.json, beside it: a crash before the rename leaves it there. */
const newFileOf = (rig) => path.join(path.dirname(rig.file()), '.jira.json.keeper.tmp');

/**
 * What the keeper does from now on with the file, the entry and the record, and with a new file that a crash left, each
 * with the milliseconds since now.
 */
function watch(t, rig) {
  const from = rig.clock.now(), seen = [], key = fileKey(rig.file());
  const note = (what) => { seen.push([what, rig.clock.now() - from]); };
  const { renameSync, rmSync } = fs, { get, store, delete: forget } = rig.secrets;
  t.mock.method(fs, 'renameSync', (a, b) => {
    renameSync(a, b);
    if (path.basename(b) === 'jira.json') note('file');
    if (path.basename(b) === `${key}.json`) note('record');
  });
  t.mock.method(fs, 'rmSync', (p, o) => {
    const isThere = fs.existsSync(p);
    rmSync(p, o);
    if (path.basename(p) === `${key}.json`) note('record gone');
    if (p === newFileOf(rig) && isThere) note('leftover gone');
  });
  rig.secrets.get = (k) => { if (k.endsWith(key)) note('entry read'); return get(k); };
  rig.secrets.store = (k, v) => { if (k.endsWith(key)) note('entry'); return store(k, v); };
  rig.secrets.delete = (k) => { if (k.endsWith(key)) note('entry gone'); return forget(k); };
  return seen;
}

test('taking over', async (t) => {
  const rig = createRig(), S1 = rig.service.signIn();
  rig.put(S1);
  fs.chmodSync(rig.file(), 0o644);
  const seen = watch(t, rig);
  await rig.look();
  assert.deepStrictEqual(rig.read(), keptOf(S1));
  assert.strictEqual(mode(rig.file()), 0o600);
  assert.deepStrictEqual(rig.entry(), S1);
  assert.deepStrictEqual(rig.record(), { file: rig.file(), id: ID, retry: null, renewedAt: 0, leftAlone: null });
  assert.deepStrictEqual(rig.keeper.status(), LASTS);
  assert.deepStrictEqual([rig.file(), `${rig.root}/x/../acme/jira.json`].map((f) => rig.keeper.keptHere(f)), [true, true]);
  assert.deepStrictEqual(seen, [['record', 0], ['entry', 0], ['entry read', 5000], ['file', 5000]]);
  assert.deepStrictEqual(fs.readdirSync(path.dirname(rig.lock())), [], 'the lock is released');

  const { mtimeMs, ino } = fs.statSync(rig.file());
  seen.length = 0;
  await rig.look();
  const after = fs.statSync(rig.file());
  assert.deepStrictEqual([after.mtimeMs, after.ino, seen], [mtimeMs, ino, []], 'a second look changes nothing');
});

test('a new sign-in that its tool wrote beside the old kept_by', async () => {
  const rig = createRig(), S1 = rig.service.signIn();
  rig.put({ ...S1, kept_by: { app: 'Acme Studio', id: 'fedcba9876543210' } });
  await rig.look();
  assert.deepStrictEqual([rig.read(), rig.entry(), rig.record().id], [keptOf(S1), S1, ID]);
});

test('a new sign-in at the last moment, just before the file is replaced', async (t) => {
  const rig = createRig(), N = rig.service.signIn(), { fsyncSync } = fs;
  rig.put(rig.service.signIn());
  const late = t.mock.method(fs, 'fsyncSync', (fd) => { late.mock.restore(); rig.put(N); fsyncSync(fd); });
  await rig.look();
  assert.deepStrictEqual([rig.read(), rig.entry()], [keptOf(N), N]);
  assert.strictEqual(rig.log.length, 1, 'only the one that is kept is said to be');
});

test('a file that changes again and again doesn\'t hold a job for ever', async () => {
  const rig = createRig();
  let stored = 0, last;
  const { store } = rig.secrets;
  rig.secrets.store = (key, value) => { stored++; return store(key, value); };
  const again = () => { last = rig.service.signIn(); rig.put(last); if (stored < 20) rig.clock.during(5000, again); };
  again();
  await rig.look();
  assert.deepStrictEqual([stored, rig.read()], [5, last]);
  assert.deepStrictEqual(fs.readdirSync(path.dirname(rig.lock())), [], 'and the next look goes on');
});

test('it looks as its window starts, and then every 10 s', async () => {
  const rig = createRig(), S1 = rig.service.signIn();
  rig.put(S1);
  rig.keeper.begin();
  await rig.clock.pass(5000);
  assert.deepStrictEqual(rig.read(), keptOf(S1));
  const S2 = rig.service.signIn();
  rig.put(S2);
  await rig.clock.pass(4999);
  assert.deepStrictEqual(rig.entry(), S1, 'no look yet');
  await rig.clock.pass(5001);
  assert.deepStrictEqual([rig.read(), rig.entry(), rig.clock.timers()], [keptOf(S2), S2, 1]);
});

test('not before the storage is known to last', async () => {
  for (const [state, keyring] of [['nextStart', 'open'], ['closed', 'closed'], ['noKeyring', 'none']]) {
    const rig = createRig({ mark: null, keyring }), S1 = rig.service.signIn();
    rig.put(S1);
    await rig.look();
    await rig.look();
    assert.deepStrictEqual(three(rig), [S1, null, null], state);
    assert.deepStrictEqual(rig.keeper.status(), { state, kept: [], notKept: [] });
    assert.ok(!fs.existsSync(path.join(rig.root, 'locks')), state);
  }
});

test('what the tool can\'t do yet', async () => {
  const rig = createRig(), S1 = rig.service.signIn(), why = 'its tool is older than 0.3.0';
  rig.put(S1);
  const asked = [];
  rig.fits = async (item) => { asked.push([item.id, fs.existsSync(rig.lock())]); return why; };
  await rig.look();
  assert.deepStrictEqual([three(rig), rig.keeper.status()], [[S1, null, null], notKept(why)]);
  assert.deepStrictEqual(asked, [['jira.json', false]], 'asked without the lock, as it may take long');
  rig.fits = async () => '';
  let meanwhile;
  rig.clock.during(5000, () => { meanwhile = rig.keeper.status(); });
  await rig.look();
  assert.deepStrictEqual([rig.read(), rig.keeper.status()], [keptOf(S1), LASTS]);
  assert.deepStrictEqual(meanwhile, { state: 'lasts', kept: [], notKept: [] }, 'nothing is in its way any more');

  const { expires_at, ...endless } = rig.service.signIn();
  const before = rig.record();
  rig.put(endless);
  await rig.look();
  assert.deepStrictEqual(three(rig), [endless, S1, before]);
  assert.deepStrictEqual(rig.keeper.status(), notKept("its sign-in doesn't say when it ends"));
  fs.rmSync(rig.file());
  await rig.look();
  assert.deepStrictEqual(rig.keeper.status(), { state: 'lasts', kept: [], notKept: [] }, 'there is nothing to keep any more');
  const S3 = rig.service.signIn();
  rig.put(S3);
  await rig.look();
  assert.deepStrictEqual([rig.read(), rig.entry(), rig.keeper.status()], [keptOf(S3), S3, LASTS]);
});

test('a look passes over a file whose job still runs', async () => {
  const rig = createRig();
  rig.put(rig.service.signIn());
  let asked = 0;
  rig.fits = () => { asked++; return new Promise(() => {}); };
  rig.keeper.begin();
  await rig.clock.pass(60e3);
  assert.strictEqual(asked, 1);
});

test('off, or nothing named, and nothing kept', async () => {
  const counted = (rig) => {
    const { get } = rig.secrets, count = { reads: 0 };
    rig.secrets.get = (key) => { count.reads++; return get(key); };
    return count;
  };
  for (const options of [{ on: false }, { names: [] }]) {
    const rig = createRig(options), count = counted(rig);
    rig.put(rig.service.signIn());
    rig.keeper.begin();
    await rig.clock.pass(60e3);
    await rig.look();
    assert.deepStrictEqual([count.reads, rig.clock.timers(), rig.log], [0, 0, []]);
    assert.deepStrictEqual(rig.keeper.status(), { state: null, kept: [], notKept: [] });
    rig.put(keptOf(rig.service.signIn(), 'fedcba9876543210'));
    assert.deepStrictEqual(await rig.keeper.renew(rig.file(), {}), { how: 'elsewhere', app: APP });
    assert.strictEqual(count.reads, 0, 'also when a part asks for one that another VS Code keeps');
    assert.deepStrictEqual(fs.readdirSync(rig.root), ['acme'], 'no file of the keeper\'s is made');
  }
  const rig = createRig({ on: false }), count = counted(rig), S1 = rig.service.signIn();
  rig.put(S1);
  rig.keeper.begin();
  await rig.clock.pass(20e3);
  rig.turn(true);
  await rig.clock.pass(5000);
  assert.deepStrictEqual([rig.read(), rig.clock.timers(), count.reads > 0], [keptOf(S1), 1, true], 'the switch turned on starts it');
});

test('those who listen are told when its status has changed, not at every look', async () => {
  const rig = createRig(), told = [];
  let others = 0;
  const listening = rig.keeper.onDidChange(() => told.push(rig.keeper.status()));
  rig.keeper.onDidChange(() => { throw new Error('long-1'); });
  rig.keeper.onDidChange(() => { others++; });
  rig.put(rig.service.signIn());
  rig.fits = async () => 'its tool is older than 0.3.0';
  rig.keeper.begin();
  await rig.clock.pass(60e3);
  assert.deepStrictEqual(told, [notKept('its tool is older than 0.3.0')]);
  rig.fits = async () => '';
  await rig.clock.pass(60e3);
  assert.deepStrictEqual(told.slice(1), [LASTS]);
  listening.dispose();
  rig.put('{}');
  await rig.clock.pass(60e3);
  assert.deepStrictEqual([told.length, others], [2, 3]);
});

test('one who asks while the user signs in anew hears that the new sign-in is kept, and hears it once', async () => {
  const rig = createRig();
  let told = 0;
  rig.keeper.onDidChange(() => { told++; });
  rig.put(rig.service.signIn());
  for (let i = 0; i < 3; i++) await rig.look();
  assert.strictEqual(told, 1, 'one who never asks is told once, not at every look');
  rig.put(rig.service.signIn());
  // the sidebar is drawn just then, and has no line to show
  assert.deepStrictEqual(rig.keeper.status(), { state: 'lasts', kept: [], notKept: [] });
  for (let i = 0; i < 3; i++) await rig.look();
  assert.deepStrictEqual([told, rig.keeper.status()], [2, LASTS]);
});

// --- renewing

/** A rig whose Jira sign-in, access-1 and long-1, has been taken over: `S1`. */
async function keeping(options) {
  const rig = createRig(options), S1 = rig.service.signIn();
  rig.put(S1);
  await rig.look();
  assert.deepStrictEqual(rig.read(), keptOf(S1));
  return Object.assign(rig, { S1 });
}
/** Goes on to when the file's token has `left` seconds. */
const untilLeft = (rig, left = 600) => rig.clock.skip((rig.read().expires_at - left) * 1000 - rig.clock.now());
const FRESH = { how: 'fresh', app: APP }, UNREACHABLE = { how: 'unreachable', why: "it can't reach the service" };
/** What a command says that gave no sign-in. */
const GAVE_NONE = [{ how: 'broken', why: 'exit code 1' }, { how: 'refused' }, UNREACHABLE];
const runs = (rig) => rig.service.runs.length;

/** Looks just before and right at the end of each gap, of so many seconds: `tries` says how many tries there were. */
async function atEachGap(rig, gaps, tries) {
  for (const gap of gaps) {
    const before = tries();
    rig.clock.skip(gap * 1e3 - 1);
    await rig.look();
    assert.strictEqual(tries(), before, `not before ${gap} s`);
    rig.clock.skip(1);
    await rig.look();
    assert.strictEqual(tries(), before + 1, `after ${gap} s`);
  }
}
const GAPS = [5, 15, 35, 55, 115, 295, 295];

/** From now on: says how often the file's lock was tried. */
function lockTries(t, rig) {
  const { openSync } = fs;
  let n = 0;
  t.mock.method(fs, 'openSync', (f, ...rest) => { if (f === rig.lock()) n++; return openSync(f, ...rest); });
  return () => n;
}

test('an ended one is renewed at once', async (t) => {
  const rig = createRig(), S1 = rig.service.signIn(), locks = lockTries(t, rig);
  rig.put(S1);
  rig.clock.skip(120 * MINUTE);
  await rig.look();
  assert.deepStrictEqual(rig.service.runs.map((r) => r.signIn), [S1]);
  assert.deepStrictEqual([rig.entry().refresh_token, rig.read()], ['long-2', keptOf(rig.entry())]);
  assert.strictEqual(locks(), 1, 'taken over and renewed under one lock');
});

test('renewing', async (t) => {
  const rig = await keeping();
  untilLeft(rig, 601);
  await rig.look();
  assert.strictEqual(runs(rig), 0);
  untilLeft(rig, 600);
  const seen = watch(t, rig), { get } = rig.secrets;
  // the lock has become old by the time the command starts, which may take 60 s
  rig.secrets.get = (key) => { const old = new Date(Date.now() - 80e3); fs.utimesSync(rig.lock(), old, old); return get(key); };
  let age;
  rig.clock.during(COMMAND_MS, () => { age = Date.now() - fs.statSync(rig.lock()).mtimeMs; });
  await rig.look();

  const S2 = rig.entry();
  assert.deepStrictEqual(S2, { ...rig.S1, access_token: 'access-2', refresh_token: 'long-2', expires_at: S2.expires_at });
  assert.deepStrictEqual(rig.read(), keptOf(S2));
  assert.ok(!fs.readFileSync(rig.file(), 'utf8').includes('long-'));
  assert.deepStrictEqual(rig.service.runs.map(({ argv, signIn }) => [argv, signIn]), [[['/acme/renew', 'Jira'], rig.S1]]);
  assert.deepStrictEqual(seen, [['entry read', 0], ['entry read', 300], ['entry', 300], ['entry read', 1300], ['file', 1300], ['record', 1300]]);
  assert.ok(age < 40e3, 'the lock is of now as the command runs');
  assert.deepStrictEqual(rig.record(), { file: rig.file(), id: ID, retry: null, renewedAt: rig.clock.now(), leftAlone: null });
});

test('a service that gives the same token again, with a new long-lived one', async () => {
  const rig = await keeping(), S2 = { ...rig.S1, refresh_token: 'long-9' };
  untilLeft(rig);
  rig.service.renew = () => ({ how: 'renewed', signIn: S2 });
  await rig.look();
  assert.deepStrictEqual([rig.read(), rig.entry(), runs(rig)], [keptOf(S2), S2, 1]);
});

test('a new sign-in in the middle', async () => {
  for (const ms of [5000, COMMAND_MS, 1000]) {
    const rig = ms === 5000 ? createRig() : await keeping();
    if (ms === 5000) rig.put(rig.service.signIn()); else untilLeft(rig);
    let N, locked;
    rig.clock.during(ms, () => {
      N = rig.service.signIn();
      rig.put(N);
      rig.clock.during(5000, () => { locked = fs.existsSync(rig.lock()); });
    });
    await rig.look();
    assert.ok(N, `the ${ms} ms were waited`);
    assert.deepStrictEqual([rig.read(), rig.entry(), rig.record().leftAlone], [keptOf(N), N, null], `in the ${ms} ms`);
    assert.strictEqual(locked, true, 'it is taken over with the lock held, which was let go to ask its tool');
  }
});

test('a new sign-in in the middle that can\'t be kept', async () => {
  const older = 'its tool is older than 0.3.0', endless = "its sign-in doesn't say when it ends";
  for (const [ms, why, lockSeen] of [[COMMAND_MS, endless, []], [COMMAND_MS, older, [false]], [5000, endless, [false]]]) {
    const rig = ms === 5000 ? createRig() : await keeping(), asked = [];
    if (ms === 5000) rig.put(rig.service.signIn());
    const N = rig.service.signIn();
    if (why === endless) delete N.expires_at;
    rig.fits = async () => { asked.push(fs.existsSync(rig.lock())); return ms === 5000 ? '' : older; };
    if (ms !== 5000) untilLeft(rig);
    rig.clock.during(ms, () => rig.put(N));
    await rig.look();
    assert.deepStrictEqual([rig.read(), rig.keeper.status()], [N, notKept(why)]);
    assert.deepStrictEqual(asked, lockSeen, 'the tool is asked without the lock');
  }
});

test('a new sign-in in the middle, and a command that doesn\'t work', async () => {
  const rig = await keeping();
  untilLeft(rig);
  rig.service.renew = () => ({ how: 'broken', why: 'exit code 1' });
  let N;
  rig.clock.during(COMMAND_MS, () => { N = rig.service.signIn(); rig.put(N); });
  await rig.look();
  assert.deepStrictEqual([rig.read(), rig.entry(), rig.record().leftAlone], [keptOf(N), N, null]);
});

test('signed out in the middle', async () => {
  for (const ms of [5000, COMMAND_MS, 1000]) {
    const rig = ms === 5000 ? createRig() : await keeping();
    if (ms === 5000) rig.put(rig.service.signIn()); else untilLeft(rig);
    rig.clock.during(ms, () => fs.rmSync(rig.file()));
    await rig.look();
    assert.deepStrictEqual(three(rig), [null, null, null], `in the ${ms} ms`);
    assert.deepStrictEqual(rig.keeper.status(), { state: 'lasts', kept: [], notKept: [] });
  }
  // by its tool, which takes both tokens out
  const rig = await keeping(), { access_token, refresh_token, ...bare } = rig.S1;
  untilLeft(rig);
  rig.clock.during(COMMAND_MS, () => rig.put(bare));
  await rig.look();
  assert.deepStrictEqual(three(rig), [bare, null, null]);
});

test('signed out, where a crash left the new file of a writing', async (t) => {
  // it may have the whole sign-in, and once the record has gone, no look comes back to it
  const rig = await keeping();
  fs.writeFileSync(newFileOf(rig), JSON.stringify(rig.S1));
  fs.rmSync(rig.file());
  const seen = watch(t, rig);
  await rig.look();
  assert.deepStrictEqual(seen, [['entry gone', 0], ['leftover gone', 1000], ['record gone', 1000]]);
  assert.deepStrictEqual([three(rig), fs.readdirSync(path.dirname(rig.file()))], [[null, null, null], []]);
});

test('what the storage has is newer', async (t) => {
  const rig = await keeping();
  untilLeft(rig);
  const S2 = rig.service.signIn();
  rig.store(S2);
  const seen = watch(t, rig);
  await rig.look();
  assert.deepStrictEqual([rig.read(), rig.entry(), runs(rig)], [keptOf(S2), S2, 0]);
  assert.deepStrictEqual(seen, [['entry read', 0], ['file', 0], ['record', 0]]);
  // also for a token that the service refused before its time
  const S3 = rig.service.signIn();
  rig.store(S3);
  assert.deepStrictEqual(await rig.renew({ refused: S2.access_token }), FRESH);
  assert.deepStrictEqual([rig.read(), runs(rig)], [keptOf(S3), 0]);
  // but one that is due itself is renewed
  const S4 = rig.service.signIn();
  rig.store(S4);
  untilLeft(rig);
  await rig.look();
  assert.deepStrictEqual(rig.service.runs.map((r) => r.signIn), [S4]);
  assert.deepStrictEqual(rig.read(), keptOf(rig.entry()));
});

test('another window renewed it meanwhile', async () => {
  const given = { access_token: 'access-9', refresh_token: 'long-9', expires_at: 2_000_000_000 };
  for (const answer of [null, { how: 'refused' }, UNREACHABLE, { how: 'broken', why: 'exit code 1' }, { how: 'broken', why: 'exit code 1', signIn: given }]) {
    const rig = await keeping();
    if (answer) rig.service.renew = () => answer;
    untilLeft(rig);
    const theirs = rig.service.signIn();
    rig.clock.during(COMMAND_MS, () => rig.store(theirs));
    await rig.look();
    const { retry: next, leftAlone } = rig.record();
    assert.deepStrictEqual([rig.read(), rig.entry(), next, leftAlone, runs(rig)], [keptOf(theirs), theirs, null, null, 1], JSON.stringify(answer));
  }
  // in the second after it was stored
  const rig = await keeping();
  untilLeft(rig);
  const theirs = rig.service.signIn();
  rig.clock.during(1000, () => rig.store(theirs));
  await rig.look();
  assert.deepStrictEqual([rig.read(), rig.entry(), rig.record().leftAlone], [keptOf(theirs), theirs, null]);
});

test('another window has a newer one meanwhile, as only the file can tell', async () => {
  // this one stops, or can't read the entry any more; the service may have refused the newer one
  const forms = [keptOf, (signIn) => refusedForm(keptOf(signIn))];
  for (const form of forms) {
    for (const { rig, name, meanwhile } of await givers()) {
      const theirs = rig.service.signIn();
      rig.clock.during(COMMAND_MS, () => {
        rig.store(theirs);
        rig.put(form(theirs));
        rig.secrets.get = async () => failing('EIO');
        meanwhile();
      });
      await rig.look();
      assert.deepStrictEqual([rig.read(), rig.entry(), runs(rig)], [form(theirs), theirs, 1], name);
    }
  }
  // one that nothing but its tokens tells from the old one
  const jwt = (exp) => ['e30', Buffer.from(JSON.stringify({ exp })).toString('base64url'), 'x'].join('.');
  const of = (n) => ({ access_token: jwt(NOW / 1000 + n * 3600), refresh_token: `long-${n}` });
  for (const form of forms) {
    const alike = createRig(), theirs = form(of(3));
    alike.put(of(1));
    await alike.look();
    alike.clock.skip(50 * MINUTE);
    alike.service.renew = () => ({ how: 'renewed', signIn: of(2) });
    alike.clock.during(COMMAND_MS, () => { alike.store(of(3)); alike.put(theirs); alike.keeper.stop(); });
    await alike.look();
    assert.deepStrictEqual([alike.read(), alike.entry(), runs(alike)], [theirs, of(3), 1]);
  }
  // or this one had read the entry just before
  for (const { rig, name } of (await givers()).slice(0, 2)) {
    const theirs = rig.service.signIn();
    rig.clock.during(COMMAND_MS, () => sleptReading(rig, () => { rig.store(theirs); rig.put(keptOf(theirs)); }));
    await rig.look();
    assert.deepStrictEqual([rig.read(), rig.entry(), runs(rig)], [keptOf(theirs), theirs, 1], name);
  }
  // the token that comes into the file, from another window that has the lock by now, may be the one of the very
  // sign-in that the command was given
  const rig = await keeping(), S2 = rig.service.signIn();
  rig.store(S2);
  untilLeft(rig, -60);
  rig.clock.during(COMMAND_MS, () => { fs.rmSync(rig.lock()); rig.put(keptOf(S2)); });
  await rig.look();
  assert.deepStrictEqual(rig.service.runs.map((r) => r.signIn), [S2]);
  assert.deepStrictEqual([rig.read(), rig.entry()], [keptOf(renewed(rig)), renewed(rig)]);
  assert.strictEqual(rig.log.at(-1), 'Jira: its sign-in has been renewed', 'it never went whole into the file');
});

test('a file that a tool writes anew while the command runs, with the token it had', async () => {
  // the given sign-in's; or an older one, where a window was closed with the newer one only in the entry. This computer
  // may have slept as well, and another window have taken over the lock.
  for (const older of [false, true]) {
    for (const slept of [false, true]) {
      const rig = await keeping(), given = older ? rig.service.signIn() : rig.S1;
      rig.store(given);
      untilLeft(rig, -60);
      rig.clock.during(COMMAND_MS, () => { rig.put({ ...rig.read(), extra: 1 }); if (slept) fs.rmSync(rig.lock()); });
      await rig.look();
      assert.deepStrictEqual(rig.service.runs.map((r) => r.signIn), [given], 'the renewed one isn\'t dropped');
      assert.deepStrictEqual([rig.read(), rig.entry()], [keptOf(renewed(rig)), renewed(rig)]);
    }
  }
  // where the entry can't tell whose the file is by now, a command that gave no sign-in changes nothing
  for (const answer of GAVE_NONE) {
    const rig = await keeping(), written = { ...rig.read(), extra: 1 };
    untilLeft(rig);
    rig.service.renew = () => answer;
    rig.clock.during(COMMAND_MS, () => { rig.put(written); rig.secrets.get = async () => failing('EIO'); });
    await rig.look();
    assert.deepStrictEqual([rig.read(), rig.entry(), rig.record().retry], [written, rig.S1, null], answer.how);
  }
});

test('a kept file that a tool writes back from an older copy while the command runs', async () => {
  // The copy's token is neither the given sign-in's nor the one the file had. A renewed sign-in goes over it: while the
  // locks are held, no new one of the user's can have been taken over. An answer without one may not, as for all this
  // window can tell, the token is a newer one's. So the command runs once more, and by then the copy's is the one that
  // the file had.
  for (const answer of [null, ...GAVE_NONE]) {
    const rig = await keeping(), copy = { ...rig.read(), extra: 1 };
    untilLeft(rig);
    await rig.look();
    const S2 = rig.entry();
    assert.deepStrictEqual([rig.read().access_token, copy.access_token], ['access-2', 'access-1']);
    untilLeft(rig);
    if (answer) rig.service.renew = () => answer;
    rig.clock.during(COMMAND_MS, () => rig.put(copy));
    await rig.look();
    assert.deepStrictEqual(rig.service.runs.slice(1).map((r) => r.signIn), answer ? [S2, S2] : [S2], 'once more only where it gave none');
    const [inFile, inStorage] = answer === null ? [keptOf(renewed(rig)), renewed(rig)]
      : { broken: [S2, null], refused: [refusedForm(copy), S2], unreachable: [copy, S2] }[answer.how];
    assert.deepStrictEqual([rig.read(), rig.entry()], [inFile, inStorage], answer ? answer.how : 'renewed');
  }
});

test('awake with no network', async () => {
  const rig = await keeping(), { renew } = rig.service, text = fs.readFileSync(rig.file(), 'utf8');
  untilLeft(rig, -3600);
  rig.service.renew = () => UNREACHABLE;
  assert.deepStrictEqual(await rig.renew({}), { how: 'offline', app: APP });
  await atEachGap(rig, GAPS, () => runs(rig));
  assert.deepStrictEqual([await rig.renew({}), runs(rig)], [{ how: 'offline', app: APP }, 8], 'a part passes over no gap');
  assert.deepStrictEqual([fs.readFileSync(rig.file(), 'utf8'), rig.entry()], [text, rig.S1]);
  assert.deepStrictEqual(rig.log.filter((l) => l.includes("can't reach the service")).length, 1, 'said once');
  rig.service.renew = renew;
  await atEachGap(rig, [295], () => runs(rig));
  assert.deepStrictEqual([rig.read(), rig.read().access_token, rig.record().retry], [keptOf(rig.entry()), 'access-2', null]);
  assert.deepStrictEqual(await rig.renew({}), FRESH);
  untilLeft(rig);
  rig.service.renew = () => UNREACHABLE;
  await rig.look();
  assert.deepStrictEqual(rig.log.filter((l) => l.includes("can't reach the service")).length, 2, 'and said anew after one that worked');
});

test('the tries come 10, 20 and 40 s after one another, then 1, 2 and 5 minutes', async () => {
  // With a look every 10 s, and a try that takes a second, the next one is at the next look. That is what the gaps are
  // for: each is counted from when a try failed, and one of 10 s would always end just after that look.
  const rig = await keeping();
  untilLeft(rig);
  rig.service.renew = async () => { await rig.clock.sleep(1000 - COMMAND_MS); return UNREACHABLE; };
  rig.keeper.begin();
  await rig.clock.pass(20 * MINUTE);
  const at = rig.service.runs.map((run) => run.at / 1e3);
  assert.deepStrictEqual(at.slice(1).map((s, i) => s - at[i]), [10, 20, 40, 60, 120, 300, 300, 300]);
});

test('refused', async () => {
  const REFUSES = { how: 'refused' }, answer = { how: 'refused', app: APP };
  const rig = await keeping(), { renew } = rig.service;
  untilLeft(rig);
  rig.service.renew = () => REFUSES;
  assert.deepStrictEqual(await rig.renew({}), answer);
  assert.deepStrictEqual([rig.read(), rig.entry()], [refusedForm(keptOf(rig.S1)), rig.S1]);
  assert.deepStrictEqual(rig.keeper.status(), LASTS);
  const { mtimeMs } = fs.statSync(rig.file());
  await atEachGap(rig, [300, 600, 1200, 2400, 3600, 3600], () => runs(rig));
  assert.strictEqual(fs.statSync(rig.file()).mtimeMs, mtimeMs, 'the file is as it was all the while');
  assert.strictEqual(rig.log.filter((l) => l.includes('refuses')).length, 1, 'said once');
  assert.deepStrictEqual([await rig.renew({}), runs(rig)], [answer, 7]);
  assert.deepStrictEqual([await rig.renew({ byUser: true }), runs(rig)], [answer, 8], 'the user waits for no gap');
  rig.service.renew = renew;
  assert.deepStrictEqual([await rig.renew({ byUser: true }), runs(rig)], [FRESH, 9]);
  assert.deepStrictEqual([rig.read(), rig.read().access_token, rig.record().retry], [keptOf(rig.entry()), 'access-2', null]);
});

test('a new sign-in after a refusal has none of its gaps', async () => {
  const rig = await keeping(), { renew } = rig.service;
  rig.service.renew = () => ({ how: 'refused' });
  await rig.renew({ refused: 'access-1' });
  const N = rig.service.signIn();
  rig.put(N);
  await rig.look();
  assert.deepStrictEqual([rig.read(), rig.record().retry], [keptOf(N), null]);
  rig.service.renew = renew;
  assert.deepStrictEqual([await rig.renew({ refused: N.access_token }), rig.read().access_token], [FRESH, 'access-3']);
});

test('a refused sign-in\'s token doesn\'t come back by itself, though it has most of its hour left', async (t) => {
  const rig = await keeping(), seen = watch(t, rig);
  rig.service.renew = () => ({ how: 'refused' });
  assert.strictEqual((await rig.renew({ refused: 'access-1' })).how, 'refused');
  assert.deepStrictEqual(seen, [['entry read', 0], ['entry read', 300], ['file', 300], ['record', 300]]);
  await atEachGap(rig, [300, 600], () => runs(rig));
  assert.deepStrictEqual(rig.read(), refusedForm(keptOf(rig.S1)));
});

test('a part asks', async () => {
  const a = await keeping(), b = a.window();
  await b.look();
  const both = [a, b].map((rig) => rig.keeper.renew(rig.file(), { refused: 'access-1' }));
  assert.deepStrictEqual(await a.clock.run(Promise.all(both)), [FRESH, FRESH]);
  assert.deepStrictEqual([a.read().access_token, runs(a)], ['access-2', 1], 'renewed once for two windows');

  a.clock.skip(59e3);
  assert.deepStrictEqual([await b.renew({ refused: 'access-2' }), runs(a)], [FRESH, 1], 'not twice in a minute');
  a.clock.skip(1e3);
  assert.deepStrictEqual([await b.renew({ refused: 'access-2' }), a.read().access_token, runs(a)], [FRESH, 'access-3', 2]);
  assert.deepStrictEqual([await a.renew({ refused: 'access-2' }), await a.renew(), runs(a)], [FRESH, FRESH, 2], 'it has a newer one');

  a.service.renew = () => UNREACHABLE;
  a.clock.skip(60e3);
  const how = async (ask) => [(await a.renew({ refused: 'access-3', ...ask })).how, runs(a)];
  assert.deepStrictEqual([await how(), await how(), await how({ byUser: true })], [['offline', 3], ['offline', 3], ['offline', 4]]);
  assert.deepStrictEqual(await a.renew({}), FRESH, 'one that nobody was refused is used');
});

test('those that ask in one window wait for each other', async (t) => {
  const rig = await keeping(), OFF_LINE = { how: 'offline', app: APP };
  const three = (ask) => rig.clock.run(Promise.all([1, 2, 3].map(() => rig.keeper.renew(`${rig.root}/x/../acme/jira.json`, ask))));
  assert.deepStrictEqual(await three({ refused: 'access-1' }), [FRESH, FRESH, FRESH]);
  assert.deepStrictEqual([rig.read().access_token, runs(rig)], ['access-2', 1]);
  const locks = lockTries(t, rig);
  untilLeft(rig);
  rig.service.renew = () => UNREACHABLE;
  assert.deepStrictEqual(await three({ byUser: true }), [OFF_LINE, OFF_LINE, OFF_LINE]);
  assert.deepStrictEqual([runs(rig), locks()], [4, 3], 'one job at a time: none of them finds the lock taken');
});

test('a renewed token that is due at once', async () => {
  const rig = await keeping();
  untilLeft(rig);
  rig.service.life = -3600;   // this computer's clock is hours ahead
  assert.deepStrictEqual(await rig.renew({}), FRESH);
  assert.deepStrictEqual([rig.read(), rig.read().access_token, rig.entry().refresh_token], [keptOf(rig.entry()), 'access-2', 'long-2']);
  await atEachGap(rig, GAPS, () => runs(rig));
  assert.deepStrictEqual([rig.read(), rig.read().access_token, await rig.renew({})], [keptOf(rig.entry()), 'access-9', FRESH]);
  assert.strictEqual(rig.log.filter((l) => l.includes('clock')).length, 1, 'said once');
  rig.service.life = 3600;
  await atEachGap(rig, [295], () => runs(rig));
  assert.strictEqual(rig.record().retry, null);
});

// --- when in doubt

const NOT_STORED = "VS Code's storage didn't keep it", CANT_WRITE = "its file can't be written";
const NONE = { how: 'none', app: '' }, UNREAD = { how: 'unread', app: APP }, OFFLINE = { how: 'offline', app: APP };
const CLOSED = { how: 'closed', app: APP };
const text = (rig) => fs.readFileSync(rig.file(), 'utf8');
const failing = (code) => { throw Object.assign(new Error('access-1 long-1'), { code }); };
const renewed = (rig) => rig.service.runs.at(-1).answer.signIn;

/** From now on jira.json can't be replaced, until again(): `tries` says how often it was tried. */
function unwritable(t) {
  const { renameSync } = fs;
  let n = 0;
  const { mock } = t.mock.method(fs, 'renameSync', (a, b) => {
    if (path.basename(b) !== 'jira.json') return renameSync(a, b);
    n++;
    return failing('EROFS');
  });
  return { tries: () => n, again: () => mock.restore() };
}

/**
 * After `fail`, which may answer how to undo it, a look leaves the `newest()` sign-in whole in its file and nowhere
 * else, and it stays there until VS Code starts again.
 */
async function leavesAlone(rig, fail, newest, why, name) {
  const secrets = { ...rig.secrets }, { renew } = rig.service;
  const undo = fail(rig);
  await rig.look();
  const signIn = newest(rig);
  assert.deepStrictEqual([rig.read(), rig.entry(), rig.record().leftAlone], [signIn, null, { start: '101', why }], name);
  assert.deepStrictEqual([rig.keeper.status(), await rig.renew({})], [notKept(why), NONE], name);
  // all works again
  Object.assign(rig.secrets, secrets);
  rig.service.renew = renew;
  if (undo) undo();
  await rig.look();
  await rig.window().look();
  assert.deepStrictEqual([rig.read(), rig.entry()], [signIn, null], `${name}: not in this start, in no window`);
  const later = rig.restart();
  assert.deepStrictEqual(later.keeper.status().notKept, [], 'what was in its way is no longer');
  await later.look();
  assert.deepStrictEqual([later.read(), later.record().leftAlone], [keptOf(later.entry()), null], `${name}: at the next`);
}

test('when in doubt, the file', async () => {
  const storing = {
    'a store that throws': ({ secrets }) => { secrets.store = async () => failing('EIO'); },
    'one that keeps nothing': ({ secrets }) => { secrets.store = async () => {}; },
    'one that can\'t be read back': ({ secrets }) => {
      const { store } = secrets;
      secrets.store = async (k, v) => { await store(k, v); secrets.get = async () => failing('EIO'); };
    },
  };
  for (const [name, fail] of Object.entries(storing)) {
    const taking = createRig(), S1 = taking.service.signIn();
    taking.put(S1);
    await leavesAlone(taking, fail, () => S1, NOT_STORED, `taking over, ${name}`);
    const rig = await keeping();
    untilLeft(rig);
    await leavesAlone(rig, fail, renewed, NOT_STORED, `renewing, ${name}`);
  }
  const later = await keeping();
  untilLeft(later);
  await leavesAlone(later, ({ clock, secrets }) => { clock.during(COMMAND_MS, () => { secrets.get = async () => failing('EIO'); }); },
    renewed, NOT_STORED, 'a storage that can\'t be read any more once the command has run');
  const broken = { how: 'broken', why: 'exit code 1' }, why = "its renew command doesn't work (exit code 1)";
  const without = await keeping(), withOne = await keeping(), S2 = withOne.service.signIn();
  untilLeft(without);
  await leavesAlone(without, ({ service }) => { service.renew = () => broken; }, () => without.S1, why, 'broken');
  untilLeft(withOne);
  await leavesAlone(withOne, ({ service }) => { service.renew = () => ({ ...broken, signIn: S2 }); }, () => S2, why, 'broken, with a sign-in');
});

test('when in doubt, the file has it before the entry goes', async (t) => {
  const rig = await keeping();
  untilLeft(rig);
  rig.secrets.store = async () => failing('EIO');
  const seen = watch(t, rig);
  await rig.look();
  assert.deepStrictEqual(seen.map(([what]) => what), ['entry read', 'entry read', 'entry', 'file', 'entry gone', 'record']);
});

test('in doubt, and its entry can\'t be deleted either', async () => {
  const rig = await keeping(), { delete: forget } = rig.secrets;
  untilLeft(rig);
  rig.secrets.store = async () => failing('EIO');
  rig.secrets.delete = async () => failing('EIO');
  await rig.look();
  assert.deepStrictEqual([rig.read(), rig.keeper.status()], [renewed(rig), notKept(NOT_STORED)]);
  rig.secrets.delete = forget;
  rig.turn(false);
  await rig.clock.pass(1000);
  assert.deepStrictEqual(three(rig), [renewed(rig), null, null], 'it goes with the record');
});

test('a new sign-in in the middle is tried too when the older one couldn\'t be stored', async () => {
  const rig = createRig(), { store } = rig.secrets;
  rig.put(rig.service.signIn());
  let N;
  rig.secrets.store = async () => { rig.secrets.store = store; };
  rig.clock.during(5000, () => { N = rig.service.signIn(); rig.put(N); });
  await rig.look();
  assert.deepStrictEqual([rig.read(), rig.entry()], [keptOf(N), N]);
});

test('a new sign-in that comes just as the older one is left alone is not', async () => {
  const taking = createRig(), renewing = await keeping();
  taking.put(taking.service.signIn());
  untilLeft(renewing);
  renewing.service.renew = () => ({ how: 'broken', why: 'exit code 1' });
  for (const rig of [taking, renewing]) {
    const { store, delete: forget } = rig.secrets, N = rig.service.signIn();
    if (rig === taking) rig.secrets.store = async () => { rig.secrets.store = store; };   // keeps nothing, once
    rig.secrets.delete = async (key) => { rig.secrets.delete = forget; await forget(key); rig.put(N); };
    await rig.look();
    assert.deepStrictEqual([rig.read(), rig.entry(), rig.record().leftAlone], [keptOf(N), N, null]);
  }
});

test('the old one that another window has put back meanwhile makes way for the renewed one', async (t) => {
  const S2 = { access_token: 'access-9', refresh_token: 'long-9', expires_at: 2_000_000_000 }, exit = { how: 'broken', why: 'exit code 1' };
  for (const answer of [{ how: 'renewed', signIn: S2 }, { ...exit, signIn: S2 }, exit, { how: 'refused' }, UNREACHABLE]) {
    const rig = await keeping(), other = rig.window();
    untilLeft(rig);
    rig.service.renew = () => answer;
    // this computer slept while the command ran, and the lock went stale
    rig.clock.during(COMMAND_MS, () => {
      rig.turn(false);
      fs.rmSync(rig.lock());
      other.keeper.changed();
    });
    await rig.look();
    await rig.look();
    assert.deepStrictEqual(three(rig), [answer.signIn || rig.S1, null, null], JSON.stringify(answer));
  }
  const letGo = (rig) => { rig.put(rig.S1); rig.records.drop(rig.file()); rig.storage.forget(rig.file()); };
  // another install has taken it over since, may even have been refused with it, and takes over the renewed one next
  for (const form of [(data) => data, refusedForm]) {
    const taken = await keeping(), theirs = form(keptForm(taken.S1, { app: 'Acme Studio', id: 'fedcba9876543210' }));
    untilLeft(taken);
    taken.clock.during(COMMAND_MS, () => { letGo(taken); taken.put(theirs); });
    await taken.look();
    assert.deepStrictEqual([three(taken), runs(taken)], [[renewed(taken), null, null], 1]);
  }
  // and where the file can't be written by then, the storage has it
  const rig = await keeping();
  untilLeft(rig);
  rig.clock.during(COMMAND_MS, () => { letGo(rig); unwritable(t); });
  await rig.look();
  assert.deepStrictEqual([rig.read(), rig.entry()], [rig.S1, renewed(rig)]);
  assert.deepStrictEqual([rig.record().id, rig.record().retry.why, rig.log.at(-1)], [ID, 'file', "Jira: its file can't be written (EROFS)"]);
});

/**
 * Rigs whose next look runs the command, which gives a sign-in with the token that the old one has: a service may give
 * that once more, with a new long-lived one, and a command may print back what it was given. `meanwhile` is what comes
 * while it runs: this computer sleeps, and another window takes the lock over, puts the old one back, as the switch has
 * gone off, and is closed as it does.
 */
async function oldTokens() {
  const rigs = [await keeping(), await keeping()];
  return rigs.map((rig, i) => {
    const { S1, records } = rig, { read } = records, signIn = i === 0 ? { ...S1, refresh_token: 'long-9' } : S1;
    untilLeft(rig);
    rig.service.renew = () => ({ how: 'renewed', signIn });
    // A job that goes on for ever reads the record in every round, and ends here at the 100th time. While its window
    // closes, it asks neither the clock nor the storage, so nothing else would end it.
    let reads = 0;
    records.read = (file) => { if (++reads === 100) throw new Error('it goes on for ever'); return read(file); };
    const meanwhile = () => { rig.turn(false); fs.rmSync(rig.lock()); rig.put(S1); };
    return { rig, signIn, meanwhile, name: ['the old token once more', 'what it was given'][i], written: i === 0 ? ['file'] : [] };
  });
}
const changesIn = (seen) => seen.map(([what]) => what).filter((what) => what !== 'entry read');

test('an answer that is whole in its file isn\'t written there again', async (t) => {
  // by its token the file still has the old one; and the entry can't go before this window has the lock again
  for (const { rig, name, signIn, meanwhile, written } of await oldTokens()) {
    rig.clock.during(COMMAND_MS, meanwhile);
    const seen = watch(t, rig);
    await rig.look();
    assert.deepStrictEqual([three(rig), changesIn(seen)], [[signIn, null, null], [...written, 'entry gone', 'record gone']], name);
  }
});

test('an answer that is whole in its file, and the window closes', async (t) => {
  for (const { rig, name, signIn, meanwhile, written } of await oldTokens()) {
    let stopped;
    rig.clock.during(COMMAND_MS, () => {
      meanwhile();
      const at = rig.clock.now();
      stopped = rig.keeper.stop().then(() => rig.clock.now() - at);
    });
    const seen = watch(t, rig);
    await rig.look();
    assert.deepStrictEqual([await stopped, rig.read(), changesIn(seen)], [COMMAND_MS / 2, signIn, written], name);
    // the next start does the rest
    const next = rig.restart();
    await next.look();
    assert.deepStrictEqual(three(next), [signIn, null, null], name);
  }
});

test('which sign-in the file has, where the service gives the same token with each new long-lived one', async () => {
  // In the second after the renewed one was stored this computer slept, and another window has taken over the lock. By
  // the hour's token alone, the old sign-in would pass for the renewed one, or a newer one for the old.
  const slept = async (on, theirs, ms = 1000) => {
    const rig = await keeping(), { renew } = rig.service;
    untilLeft(rig);
    rig.service.renew = (signIn) => { const answer = renew(signIn); answer.signIn.access_token = 'access-1'; return answer; };
    rig.clock.during(ms, () => { if (!on) rig.turn(false); fs.rmSync(rig.lock()); rig.put(theirs(rig)); });
    await rig.look();
    return Object.assign(rig, { S2: rig.service.runs[0].answer.signIn });
  };
  for (const on of [false, true]) {
    // it had read the entry before, and was closed as it put the old one back
    const rig = await slept(on, ({ S1 }) => S1);
    assert.strictEqual(rig.S2.refresh_token, 'long-2');
    assert.deepStrictEqual([rig.read(), rig.entry(), runs(rig)], on ? [keptOf(rig.S2), rig.S2, 1] : [rig.S2, null, 1], `the switch ${on ? 'on' : 'off'}`);
  }
  // it went on from the renewed one: it renewed that once more, and put the newest back, as the switch had gone off
  let S3;
  const rig = await slept(false, ({ service, entry, records, storage, file }) => {
    S3 = service.renew(entry()).signIn;
    records.drop(file());
    storage.forget(file());
    return S3;
  });
  assert.deepStrictEqual([three(rig), S3.refresh_token], [[S3, null, null], 'long-3']);
  // it put the old one back while the command ran, and another install has taken that over. Such a file has only the
  // hour's token, which is the renewed one's too, and the renewed one goes into it all the same
  const kept = await slept(false, ({ S1 }) => keptOf(S1, 'fedcba9876543210'), COMMAND_MS);
  assert.deepStrictEqual(three(kept), [kept.S2, null, null]);
});

test('a file that needs no writing, and that has changed in the second after the renewed one was stored', async () => {
  // The service gives the same token with the same end once more, and only the long-lived one is new: the file would be
  // written just as it was read. In that second this computer slept, and another window has taken over the lock.
  const slept = async (on, meanwhile) => {
    const rig = await keeping(), { renew } = rig.service, { access_token, expires_at } = rig.S1;
    untilLeft(rig);
    rig.service.renew = (signIn) => { const answer = renew(signIn); Object.assign(answer.signIn, { access_token, expires_at }); return answer; };
    rig.clock.during(1000, () => { if (!on) rig.turn(false); fs.rmSync(rig.lock()); meanwhile(rig); });
    await rig.look();
    return rig;
  };
  for (const on of [false, true]) {
    // it had read the entry before, and was closed as it put the old one back
    const rig = await slept(on, ({ put, S1 }) => put(S1));
    await rig.look();
    const newest = renewed(rig), name = `the switch ${on ? 'on' : 'off'}`;
    assert.deepStrictEqual([rig.read(), rig.entry()], on ? [keptOf(newest), newest] : [newest, null], name);
    // with the switch on, the token, which ends all the same, is renewed once more: with the newest one, never the old
    assert.deepStrictEqual(rig.service.runs.map(({ signIn }) => signIn.refresh_token), on ? ['long-1', 'long-2'] : ['long-1'], name);
  }
  // it was refused with the old one, and has taken the token out: the file is kept here still, but has another text
  const bare = await slept(true, ({ put, read }) => put(refusedForm(read())));
  assert.deepStrictEqual([bare.read(), bare.entry()], [keptOf(renewed(bare)), renewed(bare)], 'the token is back at once');
  // the user has signed out: a file that has gone isn't what was read either
  const out = await slept(true, ({ file }) => fs.rmSync(file()));
  assert.deepStrictEqual(three(out), [null, null, null], 'the entry goes at once');
});

test('an answer for a file that is no longer kept here is stored nowhere', async () => {
  // again it slept while the command ran, and another window has seen first what became of the file
  const theirs = keptForm({ access_token: 'access-9', refresh_token: 'long-9' }, { app: 'Acme Studio', id: 'fedcba9876543210' });
  for (const [name, change] of [['signed out', (rig) => fs.rmSync(rig.file())], ['kept by another install', (rig) => rig.put(theirs)]]) {
    const rig = await keeping(), other = rig.window(), stored = [], { store } = rig.secrets;
    untilLeft(rig);
    rig.clock.during(COMMAND_MS, () => {
      change(rig);
      fs.rmSync(rig.lock());
      other.keeper.look();
    });
    rig.secrets.store = (key, value) => { stored.push(key); return store(key, value); };
    await rig.look();
    assert.deepStrictEqual([runs(rig), rig.entry(), rig.record(), stored], [1, null, null, []], name);
    assert.deepStrictEqual(rig.read(), name === 'signed out' ? null : theirs, name);
  }
});

/** Rigs whose next look runs the command, which gives a sign-in: it works, it doesn't, and the window stops. */
async function givers() {
  const rigs = [await keeping(), await keeping(), await keeping()], [, broken, stopping] = rigs, { renew } = broken.service;
  rigs.forEach((rig) => untilLeft(rig));
  broken.service.renew = (signIn) => ({ how: 'broken', why: 'exit code 1', signIn: renew(signIn).signIn });
  return rigs.map((rig, i) => ({ rig, name: ['renewed', 'broken', 'stopping'][i], meanwhile: () => { if (rig === stopping) rig.keeper.stop(); } }));
}

/**
 * This computer sleeps just after the entry has been read, and another window takes over the lock. `then` is what that
 * one does before this one goes on with what the entry held, or with `held`.
 */
function sleptReading(rig, then, held) {
  const { get } = rig.secrets;
  rig.secrets.get = async (key) => {
    rig.secrets.get = get;
    const read = await get(key);
    fs.rmSync(rig.lock());
    then();
    return held === undefined ? read : held;
  };
}

// In the next five this computer slept right there, the lock went stale, and another window took it over, did its work
// and let it go. Once `lock` isn't this job's any more, what it was about to do may undo that work.

test('a take-over, and another window has taken over the lock', async (t) => {
  // it has renewed it by now, so that the entry has a newer one than this window is about to store; or it was closed
  // before it did anything, and this one goes on at once
  for (const renewedIt of [true, false]) {
    const rig = createRig(), S1 = rig.service.signIn(), S2 = rig.service.signIn(), { renameSync } = fs;
    rig.put(S1);
    const { mock } = t.mock.method(fs, 'renameSync', (a, b) => {
      renameSync(a, b);
      mock.restore();
      fs.rmSync(rig.lock());
      if (renewedIt) { rig.store(S2); rig.put(keptOf(S2)); }
    });
    await rig.look();
    const newest = renewedIt ? S2 : S1;
    assert.deepStrictEqual([rig.read(), rig.entry(), runs(rig)], [keptOf(newest), newest, 0]);
  }

  // it no longer names it, and has deleted the entry that this window has just read
  for (const which of [0, 1]) {
    const gone = createRig(), T1 = gone.service.signIn(), { get } = gone.secrets, own = gone.places;
    const locks = [gone.lock(), path.join(path.dirname(gone.file()), 'refresh.lock')];   // the tool's part has one too
    gone.places = (f) => [...own(f), { dir: path.dirname(f), make: false }];
    gone.put(T1);
    let held;
    gone.secrets.get = async (key) => {
      const read = await get(key);
      if (!read.includes('long-1')) return read;   // the mark
      gone.secrets.get = get;
      fs.rmSync(locks[which]);
      gone.records.drop(gone.file());
      await gone.storage.forget(gone.file());
      gone.clock.during(5000, () => { held = locks.map((lock) => fs.existsSync(lock)); });
      return read;
    };
    await gone.look();
    assert.deepStrictEqual([gone.read(), gone.entry(), gone.record().id], [keptOf(T1), T1, ID], `lock ${which}`);
    assert.deepStrictEqual(held, [true, true], 'it is taken over anew, with the locks taken anew');
    assert.deepStrictEqual(locks.map((lock) => fs.existsSync(lock)), [false, false]);
  }
});

test('an entry that has been read, and another window has taken over the lock', async () => {
  // it has renewed it by now, and a service may end the whole sign-in when an old token comes back late
  const rig = await keeping();
  untilLeft(rig);
  const S2 = rig.service.signIn();
  sleptReading(rig, () => { rig.store(S2); rig.put(keptOf(S2)); });
  await rig.look();
  assert.deepStrictEqual([rig.read(), rig.entry(), runs(rig)], [keptOf(S2), S2, 0], 'the old one isn\'t asked with');

  // it was closed as it renewed it, with the renewed one only in the entry
  const back = await keeping(), T2 = back.service.signIn();
  sleptReading(back, () => back.store(T2));
  back.turn(false);
  await back.clock.run(back.keeper.jobs.get(back.file()));
  assert.deepStrictEqual(three(back), [T2, null, null], 'the old one isn\'t put back');

  // it had put it back, so that there was no entry, and has taken it over again
  const again = await keeping();
  untilLeft(again);
  sleptReading(again, () => {}, null);
  await again.look();
  assert.deepStrictEqual([again.read().access_token, runs(again)], ['access-2', 1], 'nobody is signed out');
  assert.deepStrictEqual([again.read(), again.entry()], [keptOf(renewed(again)), renewed(again)]);
});

test('a command that gave no sign-in, and another window has taken over the lock', async () => {
  // It has renewed it by now, and was closed as it did, with the renewed one only in the entry. So this window's
  // command was given an old one: that one doesn't go whole into the file, and what is said of it doesn't count.
  const moments = {
    'and this one stops': (rig, renews) => { renews(); fs.rmSync(rig.lock()); rig.keeper.stop(); },
    'and the entry can\'t be read': (rig, renews) => { renews(); fs.rmSync(rig.lock()); rig.secrets.get = async () => failing('EIO'); },
    'as the entry is read': sleptReading,   // so that this one can go on at once
  };
  for (const [moment, happens] of Object.entries(moments)) {
    for (const answer of GAVE_NONE) {
      const rig = await keeping(), { get } = rig.secrets, name = `${answer.how}, ${moment}`;
      untilLeft(rig);
      const S2 = rig.service.signIn();
      rig.service.renew = () => answer;
      rig.clock.during(COMMAND_MS, () => happens(rig, () => rig.store(S2)));
      await rig.look();
      assert.deepStrictEqual(rig.read(), keptOf(happens === sleptReading ? S2 : rig.S1), name);
      assert.deepStrictEqual([rig.entry(), rig.record().retry, rig.record().leftAlone], [S2, null, null], name);
      rig.secrets.get = get;
      const next = rig.restart();
      await next.look();
      assert.deepStrictEqual([next.read(), next.entry(), runs(next)], [keptOf(S2), S2, 1], name);
    }
  }
});

test('a deletion, and another window has taken over the lock', async () => {
  // the user had signed out and has signed in anew, and that window takes it over, or was closed as it did
  for (const closed of [true, false]) {
    const rig = await keeping(), { delete: forget } = rig.secrets, N = rig.service.signIn();
    fs.rmSync(rig.file());
    rig.secrets.delete = async (key) => {
      rig.secrets.delete = forget;
      await forget(key);
      fs.rmSync(rig.lock());
      if (!closed) { fs.writeFileSync(rig.lock(), 'another window\'s'); setTimeout(() => fs.rmSync(rig.lock()), 20); }
      rig.put(N);
      rig.records.write(rig.file(), { id: ID, renewedAt: 5 });
      rig.store(N);
    };
    await rig.look();
    assert.deepStrictEqual([rig.read(), rig.entry(), rig.record().renewedAt], [keptOf(N), N, 5], 'its record stays');
  }
  // or that window is still at it, and has just written the new file: that one is nothing that a crash left
  const rig = await keeping(), N = rig.service.signIn(), { places } = rig;
  fs.rmSync(rig.file());
  rig.log.length = 0;
  rig.clock.during(1000, () => {
    fs.rmSync(rig.lock());
    rig.put(N);
    rig.store(N);
    fs.writeFileSync(newFileOf(rig), JSON.stringify(keptOf(N)));
    // it goes on, and is done, just before this one asks for the lock again
    rig.places = (at) => { rig.places = places; fs.renameSync(newFileOf(rig), rig.file()); return places(at); };
  });
  await rig.look();
  assert.deepStrictEqual([rig.read(), rig.entry(), rig.log], [keptOf(N), N, []]);
});

test('another window takes over what this one has just put back', async (t) => {
  // the entry has the only long-lived token again
  const takesOver = (rig, signIn) => {
    fs.rmSync(rig.lock());
    rig.records.write(rig.file(), { id: ID, retry: null, leftAlone: null });
    rig.store(signIn);
    rig.put(keptOf(signIn));
  };
  const moments = {
    'before the entry goes': (rig) => {
      const { renameSync } = fs, { mock } = t.mock.method(fs, 'renameSync', (a, b) => {
        renameSync(a, b);
        if (path.basename(b) === 'jira.json') { mock.restore(); takesOver(rig, rig.read()); }
      });
    },
    'as it goes': (rig) => {
      const { delete: forget } = rig.secrets;
      rig.secrets.delete = async (key) => { await forget(key); takesOver(rig, rig.read()); };
    },
  };
  for (const [moment, happens] of Object.entries(moments)) {
    for (const { rig, name, meanwhile } of (await givers()).slice(1)) {
      rig.clock.during(COMMAND_MS, () => { meanwhile(); happens(rig); });
      await rig.look();
      assert.deepStrictEqual([rig.read(), rig.entry()], [keptOf(renewed(rig)), renewed(rig)], `${name}, ${moment}`);
      assert.deepStrictEqual([rig.record().id, rig.record().leftAlone], [ID, null], `${name}, ${moment}`);
    }
  }
});

test('a command that gave no sign-in, and the window that lost the lock has put a renewed one away', async () => {
  // It waits for no lock with that one, as nobody else has it. This window has the lock, and is still told of the old
  // entry, as word of a change may come a moment late: only the file's token, which it doesn't know, says that there is
  // a newer one.
  for (const answer of GAVE_NONE) {
    const lost = await keeping(), rig = lost.window(), { entry } = rig.storage;
    untilLeft(rig);
    lost.clock.during(COMMAND_MS, () => { fs.rmSync(lost.lock()); rig.keeper.look(); });
    rig.keeper.renewWith = async (_, signIn) => {
      await rig.clock.sleep(5000);   // the other one is done by then
      rig.storage.entry = async (file) => { rig.storage.entry = entry; return { file, signIn }; };
      return answer;
    };
    await lost.look();
    const S2 = renewed(lost);
    assert.deepStrictEqual([rig.read(), rig.entry()], [keptOf(S2), S2]);
    await rig.clock.run(rig.keeper.jobs.get(rig.file()));
    assert.strictEqual(rig.storage.entry, entry, 'it has been told of the old one');
    assert.deepStrictEqual([rig.read(), rig.entry(), rig.record().retry, rig.log], [keptOf(S2), S2, null, []], answer.how);
  }
});

test('a file that another program is writing as the command ends', async () => {
  for (const { rig, name, meanwhile } of await givers()) {
    const before = text(rig);
    rig.clock.during(COMMAND_MS, () => { rig.put('{'); meanwhile(); });
    await rig.look();
    assert.deepStrictEqual([text(rig), rig.entry()], ['{', renewed(rig)], `${name}: the storage has the renewed one`);
    rig.put(before);
    const later = rig.window();
    await later.look();
    assert.deepStrictEqual([later.read(), runs(rig)], [keptOf(renewed(rig)), 1], name);
  }
  // another window has let go of it just before, and its record with it
  const rig = await keeping();
  untilLeft(rig);
  rig.clock.during(COMMAND_MS, () => { rig.put('{'); rig.records.drop(rig.file()); rig.storage.forget(rig.file()); });
  await rig.look();
  assert.deepStrictEqual([rig.entry(), rig.record().id], [renewed(rig), ID]);
  fs.rmSync(rig.file());
  await rig.look();
  assert.deepStrictEqual(three(rig), [null, null, null], 'so that the entry is known, and goes');
  // a command that gave nothing changes nothing
  const offline = await keeping();
  untilLeft(offline);
  offline.service.renew = () => UNREACHABLE;
  offline.clock.during(COMMAND_MS, () => offline.put('{'));
  await offline.look();
  assert.deepStrictEqual([text(offline), offline.entry()], ['{', offline.S1]);
});

test('a file that changes in the second after the renewed one was stored', async () => {
  const changes = {
    'another window was refused': (rig) => rig.put(refusedForm(rig.read())),
    'another window has put the old one back': (rig) => { rig.put(rig.S1); rig.records.drop(rig.file()); rig.storage.forget(rig.file()); },
  };
  for (const [name, change] of Object.entries(changes)) {
    for (const stops of [false, true]) {
      const rig = await keeping();
      untilLeft(rig);
      if (!stops) rig.secrets.store = async () => {};
      rig.clock.during(1000, () => { change(rig); if (stops) rig.keeper.stop(); });
      await rig.look();
      assert.deepStrictEqual([rig.read(), rig.entry(), runs(rig)], [renewed(rig), null, 1], `${name}, and ${stops ? 'this one stops' : 'the storage kept nothing'}`);
    }
  }
  // the storage has it: what the entry holds then is this window's own, and no other's
  const refused = await keeping(), back = await keeping();
  untilLeft(refused);
  refused.clock.during(1000, () => changes['another window was refused'](refused));
  await refused.look();
  assert.deepStrictEqual([refused.read(), refused.entry(), runs(refused)], [keptOf(renewed(refused)), renewed(refused), 1]);
  untilLeft(back);
  back.clock.during(1000, () => back.put(back.S1));   // and that window couldn't delete the entry
  await back.look();
  assert.deepStrictEqual([three(back), runs(back)], [[renewed(back), null, null], 1]);
  await back.look();
  assert.deepStrictEqual([back.read(), back.entry()], [keptOf(renewed(back)), renewed(back)]);
  // another window has gone on with it, and the service refused that very one: its token doesn't come back
  const both = await keeping();
  untilLeft(both);
  both.clock.during(1000, () => {
    both.put(refusedForm(keptOf(renewed(both))));
    both.records.write(both.file(), { retry: nextTry(null, 'refused', both.clock.now()) });
  });
  await both.look();
  assert.deepStrictEqual([both.read(), both.entry(), runs(both)], [refusedForm(keptOf(renewed(both))), renewed(both), 1]);
  assert.strictEqual(both.record().retry.why, 'refused');
});

test('a file that another program is writing just as it is to be put back', async () => {
  const rig = await keeping(), before = text(rig), { get } = rig.secrets;
  rig.secrets.get = (key) => { rig.secrets.get = get; rig.put('{'); return get(key); };
  rig.turn(false);
  await rig.clock.pass(2000);
  assert.deepStrictEqual([text(rig), rig.entry(), rig.record().id], ['{', rig.S1, ID], 'the entry has the only long-lived token');
  rig.put(before);
  await rig.look();
  assert.deepStrictEqual(three(rig), [rig.S1, null, null]);
});

test('another window was refused while the command ran', async () => {
  // this computer slept: the service had given the new sign-in long before, and took the old one no more
  for (const { rig, name, meanwhile } of await givers()) {
    rig.clock.during(COMMAND_MS, () => { rig.put(refusedForm(rig.read())); meanwhile(); });
    await rig.look();
    const [inFile, inStorage] = name === 'renewed' ? [keptOf(renewed(rig)), renewed(rig)] : [renewed(rig), null];
    assert.deepStrictEqual([rig.read(), rig.entry(), runs(rig)], [inFile, inStorage, 1], name);
  }
  // and had taken over the lock for it, so that only the token that is missing says whose the file is
  const taken = await keeping();
  untilLeft(taken);
  taken.clock.during(COMMAND_MS, () => { fs.rmSync(taken.lock()); taken.put(refusedForm(taken.read())); });
  await taken.look();
  assert.deepStrictEqual([taken.read(), taken.entry(), runs(taken)], [keptOf(renewed(taken)), renewed(taken), 1]);
  assert.strictEqual(taken.log.at(-1), 'Jira: its sign-in has been renewed', 'it never went whole into the file');
  // this one is refused as well, which is the second time
  const rig = await keeping();
  untilLeft(rig);
  rig.service.renew = () => ({ how: 'refused' });
  rig.clock.during(COMMAND_MS, () => {
    rig.put(refusedForm(rig.read()));
    rig.records.write(rig.file(), { retry: nextTry(null, 'refused', rig.clock.now()) });
  });
  await rig.look();
  assert.deepStrictEqual(rig.record().retry, { why: 'refused', step: 1, at: rig.clock.now() + 10 * MINUTE });
});

// --- a file that another program has rewritten

const REWRITTEN = 'another program has rewritten its file';
/** Another program writes the kept file back with only the keys it knows, and with a `change` of its own to them. */
const rewrites = (rig, change) => {
  const { kept_by, ...known } = rig.read();
  rig.put({ ...known, ...change });
};

test('a program that writes a kept file back with only the keys it knows costs no sign-in', async (t) => {
  const rig = await keeping();
  await leavesAlone(rig, rewrites, () => rig.S1, REWRITTEN, 'found by a look');
  const order = await keeping();
  rewrites(order, { seen: 5 });
  const seen = watch(t, order);
  await order.look();
  assert.deepStrictEqual(seen, [['entry read', 0], ['file', 0], ['entry gone', 0], ['record', 0]], 'the file has it before the entry goes');
  assert.deepStrictEqual([order.read(), mode(order.file())], [order.S1, 0o600]);
});

test('a file that another program rewrites while its sign-in is renewed gets the renewed one', async () => {
  for (const ms of [COMMAND_MS, 1000]) {
    for (const again of [false, true]) {
      const rig = await keeping(), { renew } = rig.service, name = `in the ${ms} ms, ${again ? 'the same token again' : 'a new token'}`;
      // by the hour's token alone the file has both then, the old sign-in and the renewed one
      if (again) rig.service.renew = (signIn) => { const answer = renew(signIn); answer.signIn.access_token = 'access-1'; return answer; };
      untilLeft(rig);
      await leavesAlone(rig, () => { rig.clock.during(ms, () => rewrites(rig)); }, renewed, REWRITTEN, name);
      assert.deepStrictEqual([renewed(rig).refresh_token, runs(rig)], ['long-2', 1], name);
    }
  }
  for (const { rig, name, meanwhile } of await givers()) {
    rig.clock.during(COMMAND_MS, () => { rewrites(rig); meanwhile(); });
    await rig.look();
    assert.deepStrictEqual([rig.read(), rig.entry(), rig.record().leftAlone.why, runs(rig)], [renewed(rig), null, REWRITTEN, 1], name);
  }
  // a command that gave none: the one it was given goes back
  for (const answer of GAVE_NONE) {
    const rig = await keeping(), fail = ({ service, clock }) => { service.renew = () => answer; clock.during(COMMAND_MS, () => rewrites(rig)); };
    untilLeft(rig);
    await leavesAlone(rig, fail, () => rig.S1, REWRITTEN, answer.how);
  }
  // and where the window stops then, the next start does it
  const rig = await keeping();
  untilLeft(rig);
  rig.service.renew = () => UNREACHABLE;
  rig.clock.during(COMMAND_MS, () => { rewrites(rig); rig.keeper.stop(); });
  await rig.look();
  assert.deepStrictEqual([rig.read().refresh_token, rig.entry(), rig.record().leftAlone], [undefined, rig.S1, null]);
  const next = rig.restart();
  await next.look();
  assert.deepStrictEqual([next.read(), next.entry(), next.record().leftAlone], [rig.S1, null, { start: '102', why: REWRITTEN }]);
});

test('a rewritten file with the switch off, or no longer named', async () => {
  const off = await keeping(), named = await keeping(), unnamed = named.window({ names: [] });
  rewrites(off);
  off.turn(false);
  await off.clock.pass(0);
  assert.deepStrictEqual([off.read(), off.entry()], [off.S1, null], 'at once');
  await off.clock.pass(21e3);
  assert.deepStrictEqual([three(off), off.clock.timers()], [[off.S1, null, null], 0], 'and then nothing is left to look after');
  rewrites(named);
  unnamed.keeper.begin();
  await unnamed.clock.pass(11e3);
  assert.deepStrictEqual(three(named), [named.S1, null, null]);
});

test('a file with another token and no kept_by, or with none, has its entry go', async () => {
  for (const [name, access_token] of [['another one', 'access-9'], ['none', undefined], ['an empty one', '']]) {
    for (const ms of [0, COMMAND_MS, 1000]) {
      const rig = await keeping();
      let written;
      const happens = () => { rewrites(rig, { access_token }); written = text(rig); };
      if (ms) { untilLeft(rig); rig.clock.during(ms, happens); } else happens();
      await rig.look();
      assert.deepStrictEqual([text(rig), rig.entry(), rig.record()], [written, null, null], `${name}, in the ${ms} ms`);
    }
  }
  // also where the last try failed, as long as that wasn't for the file: the entry is no newer than it
  const rig = await keeping();
  untilLeft(rig);
  rig.service.renew = () => UNREACHABLE;
  await rig.look();
  assert.strictEqual(rig.record().retry.why, 'unreachable');
  rewrites(rig, { access_token: 'access-9' });
  await rig.look();
  assert.deepStrictEqual([rig.read().access_token, rig.entry(), rig.record()], ['access-9', null, null]);
});

test('a rewritten file, and an entry that can\'t be read just now, or that is gone', async () => {
  for (const change of [{}, { access_token: 'access-9' }]) {
    const rig = await keeping(), { get } = rig.secrets, record = rig.record();
    rewrites(rig, change);
    const written = text(rig);
    rig.secrets.get = async () => failing('EIO');
    rig.log.length = 0;
    await rig.look();
    await rig.look();
    assert.deepStrictEqual([text(rig), rig.entry(), rig.record()], [written, rig.S1, record], 'nothing is dropped');
    assert.deepStrictEqual(rig.log, ["Jira: its entry in VS Code's storage can't be read now (EIO)"]);
    rig.secrets.get = get;
    await rig.look();
    assert.deepStrictEqual([rig.read(), rig.entry()], [change.access_token ? JSON.parse(written) : rig.S1, null]);
  }
  const gone = await keeping();
  await gone.storage.forget(gone.file());
  rewrites(gone);
  const written = text(gone);
  await gone.look();
  assert.deepStrictEqual([text(gone), gone.record()], [written, null], 'the token that is left stays');
});

test('a rewritten file that changes once more while its entry is read', async () => {
  // the entry has the only long-lived token of a kept form that has come back
  const back = await keeping(), kept = text(back), anew = await keeping(), N = anew.service.signIn();
  const reading = (rig, then) => { const { get } = rig.secrets; rig.secrets.get = (key) => { rig.secrets.get = get; then(); return get(key); }; };
  rewrites(back, { access_token: 'access-9' });
  reading(back, () => back.put(kept));
  await back.look();
  assert.deepStrictEqual([text(back), back.entry(), back.record().id], [kept, back.S1, ID]);
  rewrites(anew);
  reading(anew, () => anew.put(N));
  await anew.look();
  assert.deepStrictEqual([anew.read(), anew.entry(), anew.record().leftAlone], [keptOf(N), N, null], 'a new sign-in always wins');
});

test('a rewritten file that can\'t be written', async (t) => {
  const rig = await keeping();
  rewrites(rig);
  const written = text(rig), { tries, again } = unwritable(t);
  await rig.look();
  assert.deepStrictEqual([rig.record().retry.why, tries()], ['file', 1]);
  await atEachGap(rig, GAPS, tries);
  assert.deepStrictEqual([text(rig), rig.entry()], [written, rig.S1]);
  again();
  rig.clock.skip(5 * MINUTE);
  await rig.look();
  assert.deepStrictEqual([rig.read(), rig.entry(), rig.record().leftAlone.why], [rig.S1, null, REWRITTEN]);

  // Rewritten while the command ran, and the program still has it open: the entry has the renewed one by the next try,
  // and the file the old one's token. It isn't one of another sign-in for that.
  const renewing = await keeping(), held = unwritable(t);
  untilLeft(renewing);
  renewing.clock.during(COMMAND_MS, () => rewrites(renewing));
  await renewing.look();
  assert.deepStrictEqual([renewing.read().access_token, renewing.entry(), renewing.record().retry.why], ['access-1', renewed(renewing), 'file']);
  held.again();
  renewing.clock.skip(10e3);
  await renewing.look();
  assert.deepStrictEqual([renewing.read(), renewing.entry(), renewing.record().leftAlone.why], [renewed(renewing), null, REWRITTEN]);
  assert.strictEqual(runs(renewing), 1);
});

test('what a file turns out to be that was half written as the command ended', async () => {
  // The entry alone has the renewed sign-in then, and the record says until that is settled that the file is behind it.
  // So whatever token is in the file, it isn't one of another sign-in for that. A whole one counts all the same, and so
  // does signing out.
  const known = ({ access_token, expires_at }) => ({ token_type: 'Bearer', cloud_id: 'c', access_token, expires_at });
  const says = (rig) => { const record = rig.record(); return record && { retry: record.retry, leftAlone: record.leftAlone }; };
  const KEPT = { retry: null, leftAlone: null }, LEFT = { retry: null, leftAlone: { start: '101', why: REWRITTEN } };
  const OUT = { token_type: 'Bearer', cloud_id: 'c' };
  // the file; and what the file, the entry and the record come to, with the switch on and with it off
  const turns = {
    'kept, as it was': ({ S1, S2 }) => [keptOf(S1), [keptOf(S2), S2, KEPT], [S2, null, null]],
    'a new sign-in': ({ N }) => [N, [keptOf(N), N, KEPT], [N, null, null]],
    'rewritten, with the older token': ({ S1, S2 }) => [known(S1), [S2, null, LEFT], [S2, null, null]],
    'rewritten, with a new token': ({ N, S2 }) => [known(N), [S2, null, LEFT], [S2, null, null]],
    'signed out by its tool': () => [OUT, [OUT, null, null], [OUT, null, null]],
    gone: () => [null, [null, null, null], [null, null, null]],
  };
  for (const [what, turn] of Object.entries(turns)) {
    for (const on of [true, false]) {
      for (const ms of [COMMAND_MS, 1000]) {
        const rig = await keeping(), name = `${what}, the switch ${on ? 'on' : 'off'}, half written in the ${ms} ms`;
        untilLeft(rig);
        rig.clock.during(ms, () => rig.put('{'));
        await rig.look();
        const S2 = renewed(rig), behind = [S2, { retry: { why: 'file', step: 0, at: rig.clock.now() }, leftAlone: null }];
        assert.deepStrictEqual([rig.entry(), says(rig)], behind, name);
        if (!on) rig.turn(false);
        await rig.clock.pass(20e3);
        assert.deepStrictEqual([text(rig), rig.entry(), says(rig)], ['{', ...behind], `${name}: nothing changes until it can be read`);
        const [data, whenOn, whenOff] = turn({ S1: rig.S1, S2, N: rig.service.signIn() });
        if (data) rig.put(data); else fs.rmSync(rig.file());
        await rig.clock.pass(21e3);
        assert.deepStrictEqual([rig.read(), rig.entry(), says(rig), runs(rig)], [...(on ? whenOn : whenOff), 1], name);
      }
    }
  }
  // also one that came from a command that doesn't work, and where this window closes: another one goes on from there
  for (const { rig, name, meanwhile } of await givers()) {
    rig.clock.during(COMMAND_MS, () => { rig.put('{'); meanwhile(); });
    await rig.look();
    rig.put(known(rig.S1));
    await rig.window().look();
    assert.deepStrictEqual([rig.read(), rig.entry(), says(rig), runs(rig)], [renewed(rig), null, LEFT, 1], name);
  }
});

// --- a file that can't be written

test('a file that can\'t be written', async (t) => {
  const taking = createRig(), S1 = taking.service.signIn();
  taking.put(S1);
  await leavesAlone(taking, () => unwritable(t).again, () => S1, CANT_WRITE, 'taking over');

  const rig = await keeping(), before = text(rig);
  untilLeft(rig);
  const { tries, again } = unwritable(t);
  assert.deepStrictEqual(await rig.renew({}), OFFLINE);
  const S2 = renewed(rig);
  assert.deepStrictEqual([text(rig), rig.entry(), rig.record().retry.why, rig.keeper.status()], [before, S2, 'file', LASTS]);
  await atEachGap(rig, GAPS, tries);
  assert.deepStrictEqual([text(rig), rig.entry(), runs(rig)], [before, S2, 1], 'the storage has the newer one, so no command runs');
  again();
  rig.clock.skip(5 * MINUTE);
  await rig.look();
  assert.deepStrictEqual([rig.read(), rig.record().retry, runs(rig)], [keptOf(S2), null, 1]);

  const back = await keeping(), asItWas = text(back), locked = unwritable(t);
  back.turn(false);
  await back.clock.pass(0);
  assert.deepStrictEqual([text(back), back.entry(), back.record().retry.why], [asItWas, back.S1, 'file']);
  await atEachGap(back, GAPS, locked.tries);
  assert.deepStrictEqual([text(back), back.entry()], [asItWas, back.S1]);
  locked.again();
  back.clock.skip(5 * MINUTE);
  await back.look();
  assert.deepStrictEqual(three(back), [back.S1, null, null]);
});

test('a file that can\'t be written, and an entry that another window has renewed since it was read', async (t) => {
  const rig = await keeping(), { get } = rig.secrets, S2 = rig.service.signIn();
  unwritable(t);
  // it stood still right then
  rig.secrets.get = async (key) => { const read = await get(key); rig.store(S2); return read; };
  rig.turn(false);
  await rig.clock.pass(0);
  assert.deepStrictEqual([rig.entry(), rig.record().retry.why], [S2, 'file'], 'what was read isn\'t stored again over it');
});

test('neither the storage nor the file takes the renewed one at first', async (t) => {
  const rig = await keeping(), { store } = rig.secrets, noted = [];
  untilLeft(rig);
  rig.secrets.store = async (key, value) => {
    noted.push(rig.record().retry);
    return noted.length === 1 ? failing('EIO') : store(key, value);
  };
  const { again } = unwritable(t);
  await rig.look();
  const S2 = renewed(rig);
  assert.deepStrictEqual([rig.entry(), rig.record().retry.why, rig.record().leftAlone], [S2, 'file', null], 'the storage has it at the second try');
  assert.deepStrictEqual(noted, [null, null], 'and before the record says when to try again');
  again();
  rig.clock.skip(MINUTE);
  await rig.look();
  assert.deepStrictEqual([rig.read(), runs(rig)], [keptOf(S2), 1]);

  // one that a command gave which doesn't work
  const broken = await keeping(), given = broken.service.signIn();
  untilLeft(broken);
  broken.service.renew = () => ({ how: 'broken', why: 'exit code 1', signIn: given });
  const held = unwritable(t);
  await broken.look();
  assert.deepStrictEqual([broken.read(), broken.entry(), broken.record().retry.why], [keptOf(broken.S1), given, 'file']);
  held.again();

  // nor later: the old one is asked with again, which the service still takes for some minutes
  const never = await keeping();
  untilLeft(never);
  never.secrets.store = async () => failing('EIO');
  const locked = unwritable(t);
  await never.look();
  assert.deepStrictEqual([never.read(), never.entry(), never.record().retry.why], [keptOf(never.S1), never.S1, 'file']);
  locked.again();
  never.clock.skip(MINUTE);
  await never.look();
  assert.deepStrictEqual([never.read(), never.read().access_token], [renewed(never), 'access-3']);
});

test('a full disk', async (t) => {
  const rig = await keeping(), { writeFileSync } = fs;
  untilLeft(rig);
  rig.log.length = 0;
  const full = t.mock.method(fs, 'writeFileSync', (to, ...rest) => { if (/locks/.test(to)) return writeFileSync(to, ...rest); return failing('ENOSPC'); });
  rig.keeper.begin();
  await rig.clock.pass(60e3);
  assert.deepStrictEqual([rig.read(), rig.entry(), runs(rig)], [keptOf(rig.S1), renewed(rig), 1]);
  assert.deepStrictEqual(rig.log, ["Jira: its file can't be written (ENOSPC)", "Jira: its sign-in can't be looked after now (ENOSPC)"], 'each said once');
  assert.deepStrictEqual(await rig.renew({}), OFFLINE, 'there is a better token than the file\'s, which it can\'t have now');
  full.mock.restore();
  await rig.clock.pass(10e3);
  assert.deepStrictEqual([rig.read(), runs(rig)], [keptOf(renewed(rig)), 1]);
});

test('a file that was written though it is said that it couldn\'t be', async (t) => {
  const rig = createRig(), S1 = rig.service.signIn(), { renameSync } = fs;
  rig.put(S1);
  t.mock.method(fs, 'renameSync', (a, b) => { renameSync(a, b); if (path.basename(b) === 'jira.json') failing('ENOENT'); });
  await rig.look();
  assert.deepStrictEqual([rig.read(), rig.entry(), rig.record().leftAlone], [keptOf(S1), S1, null], 'the entry has the only long-lived token');
});

// --- the switch, and the company file

test('the switch turned off', async (t) => {
  // a window that was open before the company file named the second one
  const rig = createRig(), S1 = rig.service.signIn(), M1 = rig.service.signIn();
  rig.keeper.begin();
  const other = rig.window({ names: ['Jira', 'Microsoft 365'] });
  other.put(S1);
  other.put(M1, 'Microsoft 365');
  await other.look();
  assert.deepStrictEqual([other.read(), other.read('Microsoft 365')], [keptOf(S1), keptOf(M1)]);
  const seen = watch(t, rig);
  rig.turn(false);
  await rig.clock.pass(0);
  assert.deepStrictEqual([rig.read(), rig.read('Microsoft 365')], [S1, M1], 'at once');
  await rig.clock.pass(1000);
  assert.deepStrictEqual([three(rig), three(rig, 'Microsoft 365')], [[S1, null, null], [M1, null, null]]);
  assert.deepStrictEqual(seen, [['entry read', 0], ['file', 0], ['entry gone', 0], ['record gone', 1000]],
    'the record goes once the deletion is on the disk: a crash before could bring back an entry that nobody knows of');
  assert.deepStrictEqual([mode(rig.file()), rig.keeper.status()], [0o600, { state: 'lasts', kept: [], notKept: [] }]);
  await rig.clock.pass(10e3);
  assert.strictEqual(rig.clock.timers(), 0, 'nothing is left to look after');
  assert.ok(rig.log.includes(`${rig.file('Microsoft 365')}: its sign-in is whole in its file again`), 'one with no name is said by its path');
  rig.turn(true);
  await rig.clock.pass(5000);
  assert.deepStrictEqual([rig.read(), rig.read('Microsoft 365'), rig.clock.timers()], [keptOf(S1), M1, 1], 'turned on again, it acts at once');
});

test('the switch turned off in the middle', async () => {
  const rig = createRig(), S1 = rig.service.signIn();
  rig.put(S1);
  const { ino, mtimeMs } = fs.statSync(rig.file());
  rig.clock.during(5000, () => rig.turn(false));
  await rig.look();
  const after = fs.statSync(rig.file());
  assert.deepStrictEqual([three(rig), after.ino, after.mtimeMs], [[S1, null, null], ino, mtimeMs], 'the file never changed');
  // in the middle of a renewal, the next look puts the renewed one back
  for (const ms of [COMMAND_MS, 1000]) {
    const due = await keeping();
    untilLeft(due);
    due.clock.during(ms, () => due.turn(false));
    await due.look();
    await due.look();
    assert.deepStrictEqual([three(due), due.read().refresh_token], [[renewed(due), null, null], 'long-2'], `in the ${ms} ms`);
  }
});

test('with the switch off, only a record says that a file is kept here', async (t) => {
  const rig = await keeping(), there = rig.window({ nowhere: true }), { readFileSync } = fs;
  const isKept = () => [rig, there].map(({ keeper }) => keeper.keptHere(rig.file()));
  rig.turn(false);
  assert.deepStrictEqual(isKept(), [true, true], 'while it is being put back, also in a window where the keeper can\'t work');
  await rig.clock.pass(1000);
  assert.deepStrictEqual(three(rig), [rig.S1, null, null]);

  // without one the file isn't even read: a page asks this for every tool's, also where the switch was never turned on
  rig.put(keptOf(rig.S1));
  rig.records.write(rig.file('Microsoft 365'), { id: ID });   // which says nothing of this one
  let reads = 0;
  t.mock.method(fs, 'readFileSync', (file, ...rest) => { if (file === rig.file()) reads++; return readFileSync(file, ...rest); });
  assert.deepStrictEqual([isKept(), reads], [[false, false], 0]);
  rig.turn(true, () => {});   // the keeper hears of it a moment later
  assert.deepStrictEqual([isKept(), reads], [[true, false], 2], 'as before');
});

test('an entry that can\'t be deleted is tried again', async () => {
  const rig = await keeping(), { delete: forget } = rig.secrets;
  rig.secrets.delete = async () => failing('EIO');
  rig.turn(false);
  await rig.clock.pass(0);
  assert.deepStrictEqual([rig.read(), rig.entry(), rig.record().id], [rig.S1, rig.S1, ID], 'its record stays, or nobody would know of it');
  await rig.clock.pass(30e3);
  assert.strictEqual(rig.log.filter((line) => line.includes("can't be deleted")).length, 1);
  rig.secrets.delete = forget;
  await rig.clock.pass(10e3);
  assert.deepStrictEqual(three(rig), [rig.S1, null, null]);
});

test('no longer named', async (t) => {
  const before = createRig({ names: [] });   // open since before the company file named it
  before.keeper.begin();
  const rig = before.window({ names: ['Jira'] }), S1 = rig.service.signIn();
  rig.put(S1);
  await rig.look();
  before.keeper.changed();
  await rig.clock.pass(31e3);
  assert.deepStrictEqual([rig.read(), before.log], [keptOf(S1), []], 'the looks of a window that was open before leave it, also when the switch goes on');

  // starts after the name went; another one keeps it looking. The window that has the name looks 4 s later, within the
  // first gap, so that it isn't the one to try next
  const locked = unwritable(t), later = rig.window({ names: ['Microsoft 365'] });
  later.keeper.begin();
  await later.clock.pass(9e3);
  assert.deepStrictEqual([rig.read(), locked.tries()], [keptOf(S1), 1]);
  locked.again();
  await later.clock.pass(2e3);
  assert.deepStrictEqual(three(rig), [S1, null, null], 'put back at the start of a window, which goes on until it is done');
  const lines = later.log.length;
  await rig.look();
  await later.look();
  assert.deepStrictEqual([rig.read(), later.log.length], [keptOf(S1), lines], 'the window that has the name takes it over again, and the other leaves it');

  rig.keeper.stop();
  const still = unwritable(t);
  assert.deepStrictEqual(await before.renew({}), FRESH);
  still.again();
  await before.clock.pass(20e3);
  assert.deepStrictEqual(three(rig), [S1, null, null], 'put back when a part asks, and the window goes on until it is done');
});

// --- a storage that was reset, and what it can't read

test('the storage was reset', async () => {
  for (const on of [true, false]) {
    const rig = await keeping(), before = text(rig);
    rig.secrets.map.clear();
    const next = rig.restart();   // makes a new mark
    next.turn(on);
    await next.look();
    untilLeft(next);
    assert.deepStrictEqual(await next.renew({}), UNREAD);
    assert.deepStrictEqual([text(next), next.record().id, next.keeper.status().state], [before, ID, 'nextStart']);
    const later = next.restart();
    await later.look();
    assert.ok(later.storage.id() && later.storage.id() !== ID);
    assert.deepStrictEqual(three(later), [signedOutForm(keptOf(rig.S1)), null, null], `the switch ${on ? 'on' : 'off'}`);
    assert.deepStrictEqual([later.keeper.status().kept, await later.renew({})], [[], NONE]);
  }
});

test('its entry is gone', async () => {
  for (const on of [true, false]) {
    const rig = await keeping();
    await rig.storage.forget(rig.file());
    await rig.look();
    assert.deepStrictEqual(rig.read(), keptOf(rig.S1), 'not needed yet');
    if (on) untilLeft(rig); else rig.turn(false);
    await rig.clock.pass(0);
    await rig.look();
    assert.deepStrictEqual([three(rig), runs(rig)], [[signedOutForm(keptOf(rig.S1)), null, null], 0]);
  }
  // with its record gone too, or its name
  const named = await keeping();
  await named.storage.forget(named.file());
  named.records.drop(named.file());
  untilLeft(named);
  await named.look();
  assert.deepStrictEqual(three(named), [signedOutForm(keptOf(named.S1)), null, null]);
  const rig = await keeping(), later = rig.window({ names: [] });
  await rig.storage.forget(rig.file());
  later.keeper.begin();
  await later.clock.pass(0);
  assert.deepStrictEqual(three(rig), [signedOutForm(keptOf(rig.S1)), null, null]);
});

test('a lost sign-in whose file can\'t be written', async (t) => {
  const lost = {
    async 'the storage was reset'() {
      const rig = await keeping();
      rig.secrets.map.clear();
      const next = rig.restart();
      await next.look();
      return next.restart();
    },
    async 'its entry is gone'() {
      const rig = await keeping();
      await rig.storage.forget(rig.file());
      return rig;
    },
  };
  for (const [name, make] of Object.entries(lost)) {
    const rig = await make(), before = text(rig), { tries, again } = unwritable(t);
    untilLeft(rig);
    rig.log.length = 0;
    rig.keeper.begin();
    await rig.clock.pass(10 * MINUTE);
    assert.deepStrictEqual([text(rig), rig.log, tries() > 1], [before, ["Jira: its file can't be written (EROFS)"], true], `${name}: said once`);
    assert.deepStrictEqual(await rig.renew({}), name === 'its entry is gone' ? OFFLINE : UNREAD, name);
    again();
    await rig.clock.pass(5 * MINUTE);
    assert.deepStrictEqual([three(rig), runs(rig)], [[signedOutForm(JSON.parse(before)), null, null], 0], name);
  }
});

test('one whose entry alone is gone, and whose file can\'t be written, is tried by the gaps', async (t) => {
  const rig = await keeping(), before = text(rig);
  await rig.storage.forget(rig.file());
  untilLeft(rig);
  const { tries, again } = unwritable(t);
  await rig.look();
  assert.deepStrictEqual([tries(), rig.record().retry.why], [1, 'file']);
  await atEachGap(rig, GAPS, tries);
  assert.strictEqual(text(rig), before);
  again();
  rig.clock.skip(5 * MINUTE);
  await rig.look();
  assert.deepStrictEqual(three(rig), [signedOutForm(JSON.parse(before)), null, null]);
});

test('its entry is gone, and a new sign-in comes just then', async () => {
  const rig = await keeping(), { get } = rig.secrets;
  await rig.storage.forget(rig.file());
  untilLeft(rig);
  const N = rig.service.signIn();
  rig.secrets.get = (key) => { rig.secrets.get = get; rig.put(N); return get(key); };
  await rig.look();
  assert.deepStrictEqual([rig.read(), rig.entry()], [keptOf(N), N]);
});

test('its record is gone', async () => {
  const rig = await keeping(), { renew } = rig.service;
  rig.records.drop(rig.file());
  assert.deepStrictEqual([rig.keeper.keptHere(rig.file()), rig.keeper.status(), await rig.renew({})], [true, LASTS, FRESH]);
  rig.records.drop(rig.file());
  untilLeft(rig);
  rig.service.renew = () => UNREACHABLE;
  assert.deepStrictEqual(await rig.renew({}), OFFLINE);
  assert.deepStrictEqual([rig.record().id, rig.record().retry.step], [ID, 0]);
  rig.records.drop(rig.file());
  rig.service.renew = renew;
  await rig.look();
  assert.deepStrictEqual([rig.read(), rig.read().access_token, rig.record().id], [keptOf(rig.entry()), 'access-2', ID]);
  // the next look makes a new one, without which nobody would put the sign-in back
  rig.records.drop(rig.file());
  await rig.look();
  assert.deepStrictEqual(rig.record(), { file: rig.file(), id: ID, retry: null, renewedAt: 0, leftAlone: null });
  rig.turn(false);
  await rig.clock.pass(1000);
  assert.deepStrictEqual(three(rig), [renewed(rig), null, null]);
});

test('a record that lacks something, as another version\'s may, is in nobody\'s way', async () => {
  const rig = await keeping();
  const lacks = () => { fs.writeFileSync(path.join(rig.root, 'sign-ins', `${fileKey(rig.file())}.json`), JSON.stringify({ file: rig.file() })); };
  lacks();
  assert.deepStrictEqual([rig.keeper.status(), await rig.renew({})], [LASTS, FRESH]);
  untilLeft(rig);
  await rig.look();
  assert.deepStrictEqual([rig.read(), rig.record().id], [keptOf(renewed(rig)), ID]);
  lacks();
  rig.turn(false);
  await rig.clock.pass(1000);
  assert.deepStrictEqual(three(rig), [renewed(rig), null, null]);
});

test('only the mark was lost', async (t) => {
  const rig = await keeping(), { S1 } = rig;
  rig.secrets.map.delete('agenticWorks.signIns.mark');
  const next = rig.restart();
  await next.look();
  assert.deepStrictEqual([next.read(), next.entry()], [keptOf(S1), S1]);
  const later = next.restart(), locked = unwritable(t);
  await later.look();
  await later.look();
  assert.deepStrictEqual([later.read(), later.entry(), later.record().id], [keptOf(S1), S1, ID], 'nothing is lost where the file can\'t be written');
  locked.again();
  await later.look();
  assert.deepStrictEqual(three(later), [S1, null, null]);
  await later.look();
  const id = later.storage.id();
  assert.ok(id !== ID);
  assert.deepStrictEqual([later.read(), later.entry(), later.record().id], [keptOf(S1, id), S1, id]);
});

test('an entry it can\'t read just now', async () => {
  for (const on of [true, false]) {
    const rig = await keeping(), before = text(rig), record = rig.record(), { get } = rig.secrets;
    if (on) untilLeft(rig);
    rig.secrets.get = async () => failing('EIO');
    if (!on) rig.turn(false);
    assert.deepStrictEqual(await rig.renew({}), UNREAD);
    await rig.clock.pass(60e3);
    assert.deepStrictEqual([text(rig), rig.entry(), rig.record(), runs(rig)], [before, rig.S1, record, 0]);
    assert.strictEqual(rig.log.filter((line) => line.includes("can't be read")).length, 1);
    rig.put(refusedForm(rig.read()));
    assert.deepStrictEqual(await rig.renew({}), UNREAD, 'which says more than that it has no token');
    rig.put(before);
    rig.secrets.get = get;
    await rig.look();
    assert.strictEqual(rig.read().access_token, on ? 'access-2' : 'access-1');
    assert.deepStrictEqual(rig.read(), on ? keptOf(rig.entry()) : rig.S1);
  }
});

// --- others'

test('another install\'s', async () => {
  const theirs = (rig) => keptForm(rig.service.signIn(), { app: 'Acme Studio', id: 'fedcba9876543210' });
  const ELSEWHERE = { how: 'elsewhere', app: 'Acme Studio' }, NEITHER = { state: 'lasts', kept: [], notKept: [] };
  const rig = createRig();
  rig.put(theirs(rig));
  const before = text(rig);
  untilLeft(rig);
  await rig.look();
  assert.deepStrictEqual([await rig.renew({ refused: 'access-1' }), rig.keeper.status()], [ELSEWHERE, NEITHER]);
  assert.deepStrictEqual([text(rig), rig.entry(), rig.record(), rig.keeper.keptHere(rig.file())], [before, null, null, false]);

  // it has taken over a newer sign-in than the one kept here
  const ours = await keeping();
  ours.put(theirs(ours));
  const now = text(ours);
  assert.deepStrictEqual([ours.keeper.keptHere(ours.file()), ours.keeper.status()], [false, NEITHER], 'also before the next look');
  await ours.look();
  assert.deepStrictEqual([text(ours), ours.entry(), ours.record()], [now, null, null]);
  assert.deepStrictEqual([await ours.renew({}), ours.keeper.status()], [ELSEWHERE, NEITHER]);
  ours.put({ kept_by: { id: 'fedcba9876543210' } });
  assert.deepStrictEqual(await ours.renew({}), { how: 'elsewhere', app: '' }, 'one that doesn\'t say its name');
});

test('where it can\'t work', async () => {
  const rig = await keeping(), before = text(rig), record = rig.record();
  const there = rig.window({ nowhere: true });
  rig.keeper.stop();
  untilLeft(there, -60);
  there.keeper.begin();
  await there.clock.pass(60e3);
  await there.look();
  assert.deepStrictEqual([await there.renew({ byUser: true }), there.keeper.keptHere(there.file())], [UNREAD, true]);
  assert.deepStrictEqual([text(there), there.entry(), there.record(), runs(there), there.clock.timers()], [before, rig.S1, record, 0, 0]);
  assert.deepStrictEqual(there.keeper.status(), { state: null, kept: [], notKept: [] });
  rig.records.drop(rig.file());
  assert.deepStrictEqual(await there.renew({}), { how: 'elsewhere', app: APP });
});

test('a link to a kept file, or a copy of one, isn\'t signed out', async () => {
  const rig = await keeping(), before = text(rig), copy = `${rig.file()}.old`, link = `${rig.file()}.link`;
  fs.copyFileSync(rig.file(), copy);
  fs.symlinkSync(rig.file(), link);
  for (const left of [3600, -60]) {
    untilLeft(rig, left);
    for (const other of [copy, link]) {
      assert.deepStrictEqual(await rig.clock.run(rig.keeper.renew(other, { byUser: true })), UNREAD);
      assert.deepStrictEqual([fs.readFileSync(other, 'utf8'), text(rig), rig.entry()], [before, before, rig.S1]);
    }
  }
  assert.strictEqual(fs.readlinkSync(link), rig.file(), 'the link is still one');
  assert.deepStrictEqual(rig.records.all().map((r) => r.file), [rig.file()]);
});

test('a file that isn\'t kept is none, at once', async () => {
  const rig = createRig(), { get } = rig.secrets;
  let reads = 0;
  rig.secrets.get = (key) => { reads++; return get(key); };
  for (const data of [null, '{"cloud_id":"c"}', '{', rig.service.signIn()]) {
    if (data) rig.put(data);
    assert.deepStrictEqual(await rig.keeper.renew(rig.file(), { byUser: true }), NONE);
  }
  assert.strictEqual(reads, 0, 'and the storage isn\'t opened for it');
});

test('the keyring is closed', async () => {
  const rig = await keeping(), before = text(rig);
  const next = rig.restart({ keyring: 'closed' });
  next.secrets.get = async () => undefined;   // what VS Code says then
  untilLeft(next);
  await next.look();
  assert.deepStrictEqual(await next.renew({}), CLOSED);
  assert.deepStrictEqual([text(next), next.record().id, next.keeper.status()], [before, ID, { state: 'closed', kept: ['Jira'], notKept: [] }]);
  next.put(refusedForm(next.read()));
  assert.deepStrictEqual(await next.renew({}), CLOSED, 'which says more than that it has no token');
  next.put(keptOf(rig.S1, 'fedcba9876543210'));
  assert.deepStrictEqual(await next.renew({}), { how: 'elsewhere', app: APP }, 'one that is not ours needs another VS Code');
});

test('renew() before the storage has answered waits 20 s at most, then is closed', async () => {
  const rig = (await keeping()).restart(), { get } = rig.secrets;
  let answer;
  rig.secrets.get = () => new Promise((resolve) => { answer = resolve; });   // the keyring's password box is open
  untilLeft(rig, -60);
  const asked = [];
  const ask = () => rig.keeper.renew(rig.file(), {}).then((a) => asked.push(a));
  rig.keeper.begin();
  ask();
  await rig.clock.pass(19_999);
  assert.deepStrictEqual(asked, []);
  await rig.clock.pass(1);
  assert.deepStrictEqual([asked, runs(rig)], [[CLOSED], 0]);
  ask();
  await rig.clock.pass(10e3);
  rig.secrets.get = get;
  answer(await get('agenticWorks.signIns.mark'));
  await rig.clock.pass(COMMAND_MS + 1000);
  assert.deepStrictEqual([asked, rig.read().access_token, runs(rig)], [[CLOSED, FRESH], 'access-2', 1]);

  const other = (await keeping()).restart();
  other.secrets.get = async () => failing('EIO');
  assert.deepStrictEqual(await other.renew({}), UNREAD, 'an error is no closed keyring');
});

test('a storage that stops answering is one that fails', async () => {
  const never = () => new Promise(() => {}), silent = { get: never, store: never, delete: never };
  const rig = await keeping(), works = { ...rig.secrets }, asked = [];
  untilLeft(rig);
  Object.assign(rig.secrets, silent);
  rig.keeper.renew(rig.file(), {}).then((a) => asked.push(a));
  await rig.clock.pass(19_999);
  assert.deepStrictEqual(asked, []);
  await rig.clock.pass(1);
  assert.deepStrictEqual([asked, rig.read(), runs(rig)], [[UNREAD], keptOf(rig.S1), 0]);
  assert.strictEqual(rig.log.at(-1), "Jira: its entry in VS Code's storage can't be read now (ETIMEDOUT)");
  Object.assign(rig.secrets, works);
  // while the command runs: a renewed sign-in isn't this window's alone for ever
  rig.clock.during(COMMAND_MS, () => Object.assign(rig.secrets, silent));
  rig.keeper.look();
  await rig.clock.pass(MINUTE + COMMAND_MS);
  assert.deepStrictEqual([rig.read(), rig.record().leftAlone.why], [renewed(rig), NOT_STORED]);
  assert.strictEqual(rig.clock.timers(), 1, 'the one for the looks');

  const taking = createRig(), S1 = taking.service.signIn();
  taking.put(S1);
  await taking.clock.run(taking.storage.find());
  Object.assign(taking.secrets, silent);
  taking.keeper.look();
  await taking.clock.pass(MINUTE);
  assert.deepStrictEqual([taking.read(), taking.keeper.status()], [S1, notKept(NOT_STORED)]);

  const back = await keeping(), { delete: forget } = back.secrets;
  back.secrets.delete = never;
  back.turn(false);
  await back.clock.pass(20e3);
  assert.deepStrictEqual([back.read(), back.record().id], [back.S1, ID]);
  back.secrets.delete = forget;
  await back.clock.pass(10e3);
  assert.deepStrictEqual(three(back), [back.S1, null, null], 'and is asked again');
});

test('the looks while the storage hasn\'t answered, or fails', async () => {
  const rig = createRig(), S1 = rig.service.signIn();
  rig.put(S1);
  let finds = 0;
  rig.storage.find = () => { finds++; return new Promise(() => {}); };
  rig.keeper.begin();
  await rig.clock.pass(60 * MINUTE);
  assert.deepStrictEqual([finds, rig.read()], [1, S1], 'one waits for it, however long that takes');

  const failed = createRig(), { get } = failed.secrets;
  failed.put(S1);
  failed.secrets.get = async () => failing('EIO');
  failed.keeper.begin();
  await failed.clock.pass(30e3);
  assert.deepStrictEqual([failed.read(), failed.log], [S1, ["VS Code's storage can't be read now (EIO)"]]);
  failed.secrets.get = get;
  await failed.clock.pass(15e3);
  assert.deepStrictEqual(failed.read(), keptOf(S1), 'and is asked again at the next');
});

test('a storage that can\'t be read, or doesn\'t answer in 20 s, is said to be so until a look finds how it is', async () => {
  const heard = (rig) => {
    const states = [];
    rig.keeper.onDidChange(() => { states.push(rig.keeper.status().state); });
    return states;
  };
  const failed = createRig(), { get } = failed.secrets, told = heard(failed);
  failed.put(failed.service.signIn());
  failed.secrets.get = async () => failing('EIO');
  assert.strictEqual(failed.keeper.status().state, null, 'before the first answer');
  failed.keeper.begin();
  await failed.clock.pass(60e3);
  assert.deepStrictEqual([failed.keeper.status(), told], [{ state: 'unread', kept: [], notKept: [] }, ['unread']], 'said once');
  failed.secrets.get = get;
  failed.fits = () => new Promise(() => {});   // its tool takes its time, and nobody has to wait for that to hear of the end
  await failed.clock.pass(10e3);
  assert.deepStrictEqual([failed.keeper.status().state, told], ['lasts', ['unread', 'lasts']]);

  // the box for the keyring's password may be open for long: the same look goes on waiting
  const slow = (await keeping()).restart(), read = slow.secrets.get, hears = heard(slow);
  let answer;
  slow.secrets.get = () => new Promise((resolve) => { answer = resolve; });
  slow.keeper.begin();
  await slow.clock.pass(19_999);
  assert.deepStrictEqual([slow.keeper.status().state, hears], [null, []]);
  await slow.clock.pass(1);
  assert.deepStrictEqual([slow.keeper.status(), hears], [{ state: 'unread', kept: ['Jira'], notKept: [] }, ['unread']]);
  await slow.clock.pass(10 * MINUTE);
  assert.deepStrictEqual([hears, slow.log, slow.clock.timers()], [['unread'], ["VS Code's storage can't be read now (ETIMEDOUT)"], 1]);
  slow.secrets.get = read;
  answer(await read('agenticWorks.signIns.mark'));
  await slow.clock.pass(0);
  assert.deepStrictEqual([slow.keeper.status(), hears], [LASTS, ['unread', 'lasts']]);

  // this computer's clock may be set back while it waits: the looks come all the same, and so does what they say
  const back = (await keeping()).restart();
  back.secrets.get = () => new Promise(() => {});
  back.keeper.look();
  await back.clock.pass(0);
  back.clock.skip(-60 * MINUTE);
  await back.look();
  assert.strictEqual(back.keeper.status().state, 'unread');

  // one that answers in time was never in doubt, and leaves no timer but the looks'
  const quick = (await keeping()).restart(), all = heard(quick);
  quick.keeper.begin();
  await quick.clock.pass(60e3);
  assert.deepStrictEqual([all, quick.clock.timers(), quick.log], [['lasts'], 1, []]);
});

test('an unexpected error ends the job, not the keeper', async () => {
  for (const [error, line] of [[new Error('access-1 long-1'), 'Error'], [undefined, 'no code'], [Object.assign(new Error('long-1'), { code: 'EACCES' }), 'EACCES']]) {
    const rig = createRig(), S1 = rig.service.signIn();
    rig.put(S1);
    rig.fits = () => Promise.reject(error);
    rig.keeper.begin();
    await rig.clock.pass(60e3);
    assert.deepStrictEqual([rig.read(), rig.log], [S1, [`Jira: its sign-in can't be looked after now (${line})`]], 'said once');
    rig.fits = async () => '';
    await rig.clock.pass(15e3);
    assert.deepStrictEqual(rig.read(), keptOf(S1));
  }
  // the lock's folder can't be made: a part isn't told that there is no better token when nothing could be tried
  const rig = await keeping(), own = rig.places;
  rig.places = () => failing('EACCES');
  assert.deepStrictEqual([await rig.renew({}), await rig.renew({ refused: 'access-1' })], [FRESH, OFFLINE]);
  untilLeft(rig);
  assert.deepStrictEqual([await rig.renew({}), runs(rig)], [OFFLINE, 0]);
  rig.places = own;
  assert.deepStrictEqual([await rig.renew({}), runs(rig)], [FRESH, 1]);
});

// --- two files

test('two files', async () => {
  const MS = 'Microsoft 365', rig = createRig({ names: ['Jira', MS] }), S1 = rig.service.signIn();
  rig.put(S1);
  rig.put(rig.service.signIn(), MS);
  rig.keeper.begin();
  await rig.clock.pass(5000);
  assert.deepStrictEqual(rig.keeper.status(), { state: 'lasts', kept: ['Jira', MS], notKept: [] });
  const { renew } = rig.service, asked = [];
  // one hangs
  rig.service.renew = (signIn) => (signIn.refresh_token === 'long-1' ? new Promise(() => {}) : renew(signIn));
  untilLeft(rig);
  await rig.clock.pass(10e3 + COMMAND_MS + 1000);
  assert.deepStrictEqual([rig.read(), rig.read(MS).access_token], [keptOf(S1), 'access-3']);
  assert.deepStrictEqual(await rig.renew({ refused: 'access-3' }, MS), FRESH);
  rig.keeper.renew(rig.file(), {}).then((a) => asked.push(a));
  rig.clock.skip(50 * MINUTE);
  await rig.clock.pass(10e3 + COMMAND_MS + 1000);
  assert.deepStrictEqual([rig.read(MS).access_token, rig.service.runs.map((r) => r.argv[1])], ['access-4', ['Jira', MS, MS]]);
  assert.deepStrictEqual(asked, [], 'one that asks for the first waits for its job');
  rig.keeper.stop();
  await rig.clock.pass(0);
  assert.strictEqual(asked.length, 1, 'but not longer than the window lasts');
  // nor for a job of its own
  const alone = await keeping();
  alone.service.renew = () => new Promise(() => {});
  alone.keeper.renew(alone.file(), { refused: 'access-1' }).then((a) => asked.push(a));
  await alone.clock.pass(60e3);
  assert.deepStrictEqual([asked.length, runs(alone)], [1, 1]);
  alone.keeper.stop();
  await alone.clock.pass(0);
  assert.deepStrictEqual(asked[1], FRESH);
});

// --- stopping

/** Stops the keeper halfway through the next sleep of `ms`; what comes back is the milliseconds that stop() took. */
function stopsDuring(rig, ms) {
  return new Promise((resolve) => {
    rig.clock.during(ms, () => { const at = rig.clock.now(); rig.keeper.stop().then(() => resolve(rig.clock.now() - at)); });
  });
}

test('stopping in the middle of a renewal', async () => {
  for (const [ms, took] of [[COMMAND_MS, COMMAND_MS / 2], [1000, 0]]) {
    const rig = await keeping();
    untilLeft(rig);
    const stopped = stopsDuring(rig, ms);
    await rig.look();
    assert.deepStrictEqual([await stopped, three(rig)], [took, [renewed(rig), null, null]], `in the ${ms} ms`);
    assert.strictEqual(rig.read().refresh_token, 'long-2');
    const next = rig.restart();
    await next.look();
    assert.deepStrictEqual(next.read(), keptOf(renewed(rig)), 'the next start takes it over');
  }
  // the command takes longer than VS Code waits
  const slow = await keeping(), { renew } = slow.service, before = text(slow);
  untilLeft(slow);
  slow.service.renew = async (signIn) => { await slow.clock.sleep(30e3); return renew(signIn); };
  const stopped = stopsDuring(slow, COMMAND_MS), looked = slow.keeper.look();
  await slow.clock.pass(COMMAND_MS / 2 + 4000);
  assert.deepStrictEqual([await stopped, text(slow), slow.entry()], [4000, before, slow.S1]);
  await slow.clock.run(looked);
  assert.deepStrictEqual([slow.read().refresh_token, three(slow)], ['long-2', [renewed(slow), null, null]], 'whenever it comes');
});

test('stopping waits for each renewal that is under way', async () => {
  const MS = 'Microsoft 365';
  for (const [slow, whole] of [['long-1', ['long-4', 'long-3']], ['long-2', ['long-3', 'long-4']]]) {
    const rig = createRig({ names: ['Jira', MS] }), { renew } = rig.service;
    rig.put(rig.service.signIn());
    rig.put(rig.service.signIn(), MS);
    await rig.look();
    rig.service.renew = async (signIn) => { if (signIn.refresh_token === slow) await rig.clock.sleep(2000); return renew(signIn); };
    untilLeft(rig);
    const stopped = stopsDuring(rig, COMMAND_MS);
    await rig.look();
    assert.deepStrictEqual([await stopped, rig.read().refresh_token, rig.read(MS).refresh_token], [COMMAND_MS / 2 + 2000, ...whole]);
  }
});

test('stopping while the storage takes the renewed one, and never answers', async () => {
  for (const what of ['store', 'get']) {
    const rig = await keeping(), { store } = rig.secrets;
    untilLeft(rig);
    rig.secrets.store = async (k, v) => {
      if (what === 'get') { await store(k, v); rig.secrets.get = () => new Promise(() => {}); return undefined; }
      return new Promise(() => {});
    };
    rig.keeper.look();
    await rig.clock.pass(COMMAND_MS + 1000);
    assert.deepStrictEqual(rig.read(), keptOf(rig.S1));
    await rig.clock.run(rig.keeper.stop());
    assert.deepStrictEqual(three(rig), [renewed(rig), null, null], what);
  }
  // it stops answering while the command runs
  const rig = await keeping();
  untilLeft(rig);
  rig.clock.during(COMMAND_MS, () => { rig.secrets.get = () => new Promise(() => {}); });
  rig.keeper.look();
  await rig.clock.pass(COMMAND_MS);
  assert.deepStrictEqual(rig.read(), keptOf(rig.S1));
  await rig.clock.run(rig.keeper.stop());
  assert.deepStrictEqual(three(rig), [renewed(rig), null, null]);
});

test('stopping where the file can\'t be written', async (t) => {
  const rig = await keeping();
  untilLeft(rig);
  const stopped = stopsDuring(rig, COMMAND_MS), { again } = unwritable(t);
  await rig.look();
  await stopped;
  assert.deepStrictEqual([rig.read(), rig.entry(), rig.record().retry.why], [keptOf(rig.S1), renewed(rig), 'file'], 'the entry has the renewed one');
  again();
  const next = rig.restart();
  next.clock.skip(MINUTE);
  await next.look();
  assert.deepStrictEqual([next.read(), runs(next)], [keptOf(renewed(rig)), 1]);
});

test('a take-over that is waiting is given up when the window stops', async () => {
  const names = ['Jira', 'Microsoft 365'], rig = createRig({ names }), S1 = rig.service.signIn();
  rig.put(S1);
  rig.put(rig.service.signIn(), 'Microsoft 365');
  const { ino } = fs.statSync(rig.file()), stopped = stopsDuring(rig, 5000);
  await rig.look();
  assert.deepStrictEqual([await stopped, rig.read(), fs.statSync(rig.file()).ino], [0, S1, ino], 'both at once');
  assert.strictEqual(rig.keeper.ends.size, 0, 'no wait is remembered');
  const reloaded = rig.window({ names });   // in the same start: nothing was in doubt
  await reloaded.look();
  assert.deepStrictEqual([reloaded.read(), reloaded.entry(), reloaded.keeper.status().kept], [keptOf(S1), S1, names]);
  assert.strictEqual(reloaded.keeper.ends.size, 0);
});

test('a wait for a lock, or for the tool, is given up when the window stops', async () => {
  const rig = createRig(), S1 = rig.service.signIn();
  rig.put(S1);
  fs.mkdirSync(path.dirname(rig.lock()), { recursive: true });
  fs.writeFileSync(rig.lock(), 'another window\'s');
  const looked = rig.keeper.look();
  await rig.clock.pass(0);
  rig.keeper.stop();
  await rig.clock.run(looked);
  assert.deepStrictEqual(three(rig), [S1, null, null]);

  const asking = createRig(), M1 = asking.service.signIn();
  asking.put(M1);
  asking.fits = () => new Promise(() => {});
  const other = asking.keeper.look();
  await asking.clock.pass(0);
  asking.keeper.stop();
  await asking.clock.run(other);
  assert.deepStrictEqual(three(asking), [M1, null, null]);
});

test('nothing starts once the window stops', async () => {
  const rig = await keeping(), before = text(rig);
  untilLeft(rig);
  rig.keeper.begin();
  await rig.clock.run(rig.keeper.stop());
  assert.strictEqual(rig.clock.timers(), 0);
  rig.keeper.changed();
  await rig.look();
  assert.deepStrictEqual(await rig.renew({ byUser: true }), FRESH);
  assert.deepStrictEqual([text(rig), rig.entry(), runs(rig), rig.clock.timers()], [before, rig.S1, 0, 0]);

  // just before the command runs
  const reading = await keeping(), { get } = reading.secrets;
  untilLeft(reading);
  reading.secrets.get = async (key) => { reading.keeper.stop(); return get(key); };
  await reading.look();
  assert.deepStrictEqual([reading.read(), reading.entry(), runs(reading)], [keptOf(reading.S1), reading.S1, 0]);
  reading.records.drop(reading.file());
  assert.deepStrictEqual([await reading.renew({ byUser: true }), reading.record()], [FRESH, null], 'nor is a record made that has gone');

  // while the storage hasn't answered
  const next = rig.restart(), read = next.secrets.get;
  let answer;
  next.secrets.get = () => new Promise((resolve) => { answer = resolve; });
  const looked = next.keeper.look(), asked = next.keeper.renew(next.file(), {});
  await next.clock.pass(0);
  await next.keeper.stop();
  assert.deepStrictEqual([await next.clock.run(asked), next.clock.now()], [UNREAD, rig.clock.now()], 'nor does a part wait for it any longer');
  next.secrets.get = read;
  answer(await read('agenticWorks.signIns.mark'));
  await next.clock.run(looked);
  assert.deepStrictEqual([text(next), runs(next)], [before, 0]);
});

test('a window that stops with nothing under way sets no timer, and is done at once', async () => {
  const rig = await keeping(), asked = [];
  for (const how of ['sleep', 'every']) {
    const own = rig.clock[how];
    rig.clock[how] = (ms, ...rest) => { asked.push([how, ms]); return own(ms, ...rest); };
  }
  await rig.keeper.stop();   // and nothing moves the clock on
  assert.deepStrictEqual(asked, []);
});

test('a log that has been closed is in nobody\'s way', async () => {
  const rig = await keeping();
  rig.log = null;   // writing to it throws
  untilLeft(rig);
  await rig.look();
  assert.deepStrictEqual([rig.read(), rig.read().access_token, rig.record().renewedAt], [keptOf(rig.entry()), 'access-2', rig.clock.now()]);
});

// --- the log, after all the others

test('the log', () => {
  assert.deepStrictEqual(said.filter((line) => /access-|long-/.test(line)), []);
  const lines = said.filter((line) => line.startsWith('Jira: ')).map((line) => line.replace(/ \((E[A-Z]+|Error|no code)\)$/, ' (an error)'));
  assert.deepStrictEqual([...new Set(lines)].sort(), [
    "Jira: VS Code's storage no longer has its sign-in, so it is signed out",
    "Jira: its entry in VS Code's storage can't be deleted now (an error)",
    "Jira: its entry in VS Code's storage can't be read now (an error)",
    "Jira: its file can't be written (an error)",
    'Jira: its file has the newer token now',
    "Jira: its new token has ended or is about to, by this computer's clock",
    "Jira: its sign-in can't be looked after now (an error)",
    "Jira: its sign-in can't be renewed now (its renew command: it can't reach the service)",
    'Jira: its sign-in has been renewed',
    "Jira: its sign-in is kept in VS Code's storage now",
    'Jira: its sign-in is no longer kept here',
    'Jira: its sign-in is whole in its file again',
    "Jira: its sign-in stays in its file: VS Code's storage didn't keep it",
    'Jira: its sign-in stays in its file: another program has rewritten its file',
    "Jira: its sign-in stays in its file: its file can't be written",
    "Jira: its sign-in stays in its file: its renew command doesn't work (exit code 1)",
    "Jira: its sign-in stays in its file: its sign-in doesn't say when it ends",
    'Jira: its sign-in stays in its file: its tool is older than 0.3.0',
    'Jira: the service refuses its sign-in, so its file has no token now',
  ]);
});
