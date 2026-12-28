'use strict';
require('./ownTemp');   // what this file makes in the temp folder goes as it ends
// The keeper of a company's sign-ins (src/keeper.js, note 140) when something else happens in the middle of what it
// does. First two windows at one file, each in a process of its own. Then, in one process, what may happen at any time,
// right after every single step of it, and not only after those that somebody thought of. What it does undisturbed, and
// what it says, is in keeper.test.js.
const test = require('node:test');
const assert = require('node:assert');
const { spawn, spawnSync } = require('node:child_process');
const { once } = require('node:events');
const fs = require('node:fs');
const path = require('node:path');
const { setTimeout: sleep } = require('node:timers/promises');
const { fileKey, readSignIn, keptForm, refusedForm } = require('../src/keptFile');
const { createRig, filesIn, said, APP, ID } = require('./fixtures/keeperRig');
const { WINDOW, save, load, notesIn, hold, letGo } = require('./fixtures/keeperWindow');

const MINUTE = 60e3;
const keptOf = (signIn) => keptForm(signIn, { app: APP, id: ID });

/** The lock is 100 s old, as after a sleep: it goes by the real clock, and after 90 s another window takes it over. */
function age(rig) {
  const then = new Date(Date.now() - 100e3);
  if (fs.existsSync(rig.lock())) fs.utimesSync(rig.lock(), then, then);
}

// --- two windows, each in a process of its own

/** A window that looks once. One that still runs at the end of the test, or stands still, is killed then. */
function startWindow(t, rig) {
  const child = spawn(process.execPath, [WINDOW, rig.root, 'look', rig.start], { stdio: ['ignore', 'pipe', 'inherit'] });
  const kill = () => { child.kill('SIGKILL'); };
  process.on('exit', kill);
  t.after(() => { process.off('exit', kill); kill(); });
  const closed = once(child, 'close');
  let text = '';
  child.stdout.setEncoding('utf8').on('data', (part) => { text += part; });
  const lines = () => text.split('\n').filter(Boolean);
  /** Resolves to all that it said, once it has come to its end by itself. */
  const ended = async () => {
    assert.deepStrictEqual(await closed, [0, null]);
    said.push(...lines());
    return lines();
  };
  return { child, lines, ended };
}

/** Waits until the other processes have come that far, a minute at most: a busy computer needs its time. */
async function until(isSo, what) {
  for (const end = Date.now() + MINUTE; !isSo();) {
    assert.ok(Date.now() < end, `it never comes: ${what}`);
    await sleep(10);
  }
}

/** What two windows say that find the same, and then ask for the lock at the same moment: first the one with less. */
async function bothAtOnce(t, rig) {
  save(rig);
  hold(rig, 'lock');
  const windows = [startWindow(t, rig), startWindow(t, rig)];
  await until(() => windows.every(({ lines }) => lines().includes('wants the lock')), 'both want the lock');
  letGo(rig, 'lock');
  const both = [await windows[0].ended(), await windows[1].ended()];
  load(rig);
  return both.sort((a, b) => a.length - b.length);
}

/** A rig that took its sign-in over 55 minutes ago, by the real clock, so that its token is due. */
async function dueNow() {
  const rig = createRig({ now: Date.now() - 55 * MINUTE });
  rig.put(rig.service.signIn());
  await rig.look();
  return rig;
}

const RENEWS = ['wants the lock', 'stores a secret', 'Jira: its sign-in has been renewed'];
const TAKES_OVER = ['wants the lock', 'stores a secret', "Jira: its sign-in is kept in VS Code's storage now"];

test('two windows', { concurrency: true }, async (t) => {
  await Promise.all([
    t.test('both find the token due at once: the command runs once', async (t) => {
      const rig = await dueNow();
      assert.deepStrictEqual(await bothAtOnce(t, rig), [['wants the lock'], RENEWS]);
      assert.deepStrictEqual(notesIn(rig), ['runs', 'has the answer']);
      const S2 = rig.service.find('long-2').signIn;
      assert.deepStrictEqual([rig.read(), rig.entry()], [keptOf(S2), S2]);
    }),
    t.test('both find a whole sign-in: one entry, and the file is kept once', async (t) => {
      const rig = createRig({ now: Date.now() }), S1 = rig.service.signIn();
      rig.put(S1);
      assert.deepStrictEqual(await bothAtOnce(t, rig), [['wants the lock'], TAKES_OVER]);
      assert.deepStrictEqual([rig.read(), rig.entry()], [keptOf(S1), S1]);
    }),
    t.test('one stands still while its command runs, the other renews, and the first then changes nothing',
      { skip: process.platform === 'win32' && 'SIGSTOP is POSIX' }, async (t) => {
        const rig = await dueNow();
        save(rig);
        hold(rig, 'command');
        const first = startWindow(t, rig);
        await until(() => notesIn(rig).length === 1, 'its command runs');
        first.child.kill('SIGSTOP');
        age(rig);
        letGo(rig, 'command');
        await until(() => notesIn(rig).length === 2, 'its command has the answer');

        assert.deepStrictEqual(await startWindow(t, rig).ended(), RENEWS);
        const then = filesIn(rig.root);
        first.child.kill('SIGCONT');
        assert.deepStrictEqual(await first.ended(), ['wants the lock']);
        assert.deepStrictEqual(filesIn(rig.root), then);
        load(rig);
        const S3 = rig.service.find('long-3').signIn;
        assert.deepStrictEqual([rig.read(), rig.entry()], [keptOf(S3), S3]);
      }),
  ]);
});

// --- whatever happens after each effect

/** What a file of the rig's is called here: the sign-in's own `file`, its record `record`, and others by their name. */
function nameOf(rig, at) {
  const name = path.basename(at).replace(fileKey(rig.file()), 'record');
  return { 'jira.json': 'file', 'record.json': 'record' }[name] || name;
}

/**
 * Calls `then` right after each effect of the rig's keeper, with its number and its name. An effect is a file written,
 * renamed or removed in the rig's folder, a secret stored or deleted, or an answer of the service's; but nothing that
 * `then` does itself.
 */
function onEffects(t, rig, then) {
  const { secrets, service } = rig, { store, delete: forget } = secrets, { renew } = service;
  const seen = [];             // the effects: { what, how }
  const changes = [];          // those of the secrets: { at, key, was }
  const opened = new Map();    // the number of an open file → its path, as some are written by it
  let within = false, over = false;
  const inside = (act) => { within = true; try { return act(); } finally { within = false; } };
  const did = (what, how) => { seen.push({ what, how }); inside(() => then(seen.length, `${what} (${how})`)); };
  const goesOn = () => { if (over) throw Object.assign(new Error('VS Code has ended'), { code: 'EIO' }); };

  const isEffect = {
    openSync: (at, flags = 'r') => flags !== 'r',   // it makes the file, or empties it
    writeSync: () => true, writeFileSync: () => true, renameSync: () => true, unlinkSync: () => true,
    rmSync: (at) => fs.existsSync(at),
  };
  const mocks = Object.keys(isEffect).map((call) => {
    const real = fs[call];
    return t.mock.method(fs, call, (...args) => {
      const at = typeof args[0] === 'number' ? opened.get(args[0]) || '' : args[0];
      if (within || !at.includes(path.basename(rig.root)) || !isEffect[call](...args)) return real(...args);
      goesOn();
      const out = inside(() => real(...args));
      if (call === 'openSync') opened.set(out, at);
      did(nameOf(rig, call === 'renameSync' ? args[1] : at), call);
      return out;
    });
  });
  const changing = (act, how) => async (key, value) => {
    goesOn();
    changes.push({ at: rig.clock.now(), key, was: secrets.map.get(key) });
    await act(key, value);
    did('entry', how);
  };
  secrets.store = changing(store, 'stored');
  secrets.delete = changing(forget, 'deleted');
  service.renew = (signIn) => {
    goesOn();
    const answer = renew(signIn);
    did(answer.how, 'by the service');
    return answer;
  };
  return {
    /** The service's answers, and what was changed of the file, the entry and the record; other names have a dot. */
    order: () => seen.map(({ what }) => what).filter((what) => !what.includes('.')).join(', '),
    /** Nothing more happens: whatever is tried from now on throws. */
    end() { over = true; },
    /**
     * The secrets as the disk may still have them: VS Code writes a change there up to 200 ms after it was made. All of
     * them are of one entry here, so the disk has what that was before the first of the late ones.
     */
    onDisk() {
      const map = new Map(secrets.map), late = changes.find(({ at }) => rig.clock.now() - at < 200);
      if (late && late.was === undefined) map.delete(late.key);
      else if (late) map.set(late.key, late.was);
      return map;
    },
    stop() {
      for (const { mock } of mocks) mock.restore();
      Object.assign(secrets, { store, delete: forget });
      service.renew = renew;
    },
  };
}

// What the keeper is about to do:
//
//   whole      the sign-in is still whole in its file; else it was taken over before
//   due        and is to be renewed now
//   odd        how that goes (keeperRig.js)
//   drops      VS Code's storage doesn't keep the next secret, and doesn't say so
//   rewritten  another program writes the file back with only the keys it knows, 'before' this or while it 'renews'; or
//              'slowly': it has written half of that as the command ends, and the rest once the renewed one is stored
//   off        the switch is turned off, which starts it
//   order      what it changes then, by the note ("What it writes, and in what order")
const JOBS = {
  'taking over': { whole: true, order: 'record, entry, file' },
  'taking over one whose token has ended': { whole: true, due: true, order: 'record, entry, file, renewed, entry, file, record' },
  renewing: { due: true, order: 'renewed, entry, file, record' },
  'a refusal': { due: true, odd: 'refused', order: 'refused, file, record' },
  'putting back': { off: true, order: 'file, entry, record' },
  "in doubt, as the command doesn't work": { due: true, odd: 'broken', order: 'broken, file, entry, record' },
  "in doubt, as the storage doesn't keep it": { due: true, drops: true, order: 'renewed, entry, file, entry, record' },
  'in doubt, as another program has rewritten its file': { rewritten: 'before', order: 'file, entry, record' },
  'in doubt, as another program rewrites its file while it is renewed': { due: true, rewritten: 'renews', order: 'renewed, file, entry, record' },
  'in doubt, as another program has written half of its file by the time it is renewed': { due: true, rewritten: 'slowly', order: 'renewed, record, entry, file, entry, record' },
};

/** A rig that is about to do the job. Once it is mended, nothing is odd any more. */
async function ready({ whole, due, odd = null, drops, rewritten }) {
  const rig = createRig(), { service, secrets } = rig, { store } = secrets, { renew } = service;
  const { writeFileSync } = fs;   // by itself, as this is no effect of the keeper's
  let first = '', all = '';       // what the other program has written at first, and in the end
  const rewrites = () => {
    const { kept_by, ...known } = rig.read() || {};
    if (!kept_by) return;
    all = JSON.stringify(known);
    first = rewritten === 'slowly' ? all.slice(0, 20) : all;
    writeFileSync(rig.file(), first);
  };
  // the rest of it, where nobody else has written the file, or deleted it, since
  const finishes = () => { if (first && fs.existsSync(rig.file()) && fs.readFileSync(rig.file(), 'utf8') === first) writeFileSync(rig.file(), all); };
  rig.put(service.signIn());
  if (!whole) await rig.look();
  if (due) rig.clock.skip(50 * MINUTE);
  service.state.odd = odd;
  if (drops) {
    secrets.store = async (key, value) => {
      if (!drops) return store(key, value);
      drops = false;
      service.state.doubted.push(JSON.parse(value).signIn.refresh_token);
    };
  }
  if (rewritten) service.state.doubted.push('long-1');
  if (rewritten === 'before') rewrites();
  if (rewritten === 'slowly') secrets.store = async (key, value) => { await store(key, value); finishes(); };
  if (rewritten === 'renews' || rewritten === 'slowly') {
    service.renew = (signIn) => {
      const answer = renew(signIn);
      if (rewritten) { service.state.doubted.push(answer.signIn.refresh_token); rewrites(); rewritten = ''; }
      return answer;
    };
  }
  return Object.assign(rig, { finishes, mend() { service.state.odd = null; secrets.store = store; rewritten = ''; } });
}

// What happens right after one of its effects, in that very moment, and what the `run` (tryAt) then has to know of it
const EVENTS = {
  'a crash'(run) {
    run.disk = run.effects.onDisk();
    run.effects.end();
  },
  'a crash, with all on the disk,'(run) {   // where VS Code was quicker than its 200 ms
    run.disk = new Map(run.rig.secrets.map);
    run.effects.end();
  },
  'a new sign-in'(run) {
    run.N = run.rig.service.signIn();
    run.rig.put(run.N);
  },
  'signing out'(run) {
    fs.rmSync(run.rig.file(), { force: true });
    run.out = true;
  },
  'a crash, then signing out,'(run) {   // before VS Code starts again
    EVENTS['a crash'](run);
    EVENTS['signing out'](run);
  },
  'a crash, then a new sign-in,'(run) {
    EVENTS['a crash'](run);
    EVENTS['a new sign-in'](run);
  },
  'a crash, then a new sign-in with the switch off,'(run) {
    EVENTS['a crash, then a new sign-in,'](run);
    run.on = false;
    run.rig.turn(false, () => {});   // no window is there to hear of it
  },
  'turning the switch'(run) {   // off, or on again where that is what started the job
    run.on = !run.on;
    run.rig.turn(run.on, queueMicrotask);   // the window hears of it between two of its steps, and never within one
  },
  // of 2 minutes. In the last 20 s of them, another window of the same start does all that it wants
  'a sleep'({ rig, on, wrong }) {
    rig.clock.skip(100e3);
    age(rig);
    save(rig);
    const args = [WINDOW, rig.root, 'meanwhile', rig.start, String(rig.clock.now()), on ? 'on' : 'off'];
    const { status, stdout, stderr } = spawnSync(process.execPath, args, { encoding: 'utf8' });
    load(rig);
    rig.clock.skip(20e3);
    said.push(...stdout.split('\n'));
    if (status !== 0 || stderr) wrong.push(`the other window ended with ${status}: ${stderr}`);
  },
};

/** The sign-ins in the storage, which has the mark beside them. */
const signInsIn = (secrets) => [...secrets.values()].map((text) => JSON.parse(text).signIn).filter(Boolean);

/** Whether the service still takes the sign-in, and where a new one has come, whether it is that or renewed from it. */
function isGood({ rig: { service }, N }, signIn) {
  const firstOf = ({ refresh_token: long }) => service.find(long).first;
  return service.takes(signIn.refresh_token) && (!N || firstOf(signIn) === firstOf(N));
}

/** What has to be true after each effect: only the user can read the file, and it or the storage has a good sign-in. */
function check(run, name) {
  const { rig, effects, out, wrong } = run, dir = path.dirname(rig.file());
  for (const one of fs.readdirSync(dir)) {
    if ((fs.statSync(path.join(dir, one)).mode & 0o777) !== 0o600) wrong.push(`others can read ${one} after ${name}`);
  }
  // were VS Code to end now, the disk would have either of these
  for (const secrets of out ? [] : [rig.secrets.map, effects.onDisk()]) {
    const there = [readSignIn(rig.file()).data, ...signInsIn(secrets)].filter(Boolean);   // the file may be half written
    if (!there.some((signIn) => isGood(run, signIn))) wrong.push(`no good sign-in is left after ${name}`);
  }
}

/** The rig's window and another one look, as every window does every 10 s, until nothing changes any more. */
async function untilQuiet(rig) {
  const windows = [rig, rig.window()], seen = () => JSON.stringify([filesIn(rig.root), [...rig.secrets.map]]);
  for (let before = null, after = seen(), n = 0; before !== after; [before, after] = [after, seen()]) {
    assert.ok(n++ < 10, 'it goes on for ever');
    rig.clock.skip(10e3);
    for (const window of windows) await window.look();
  }
}

/** VS Code starts again a minute after it ended, with what the disk has, and the lock that it left is old enough. */
function startAgain({ rig, disk }) {
  const { map } = rig.secrets;
  map.clear();
  for (const [key, value] of disk) map.set(key, value);
  age(rig);
  rig.clock.skip(MINUTE);
  return rig.restart();
}

// How it may end, in the note's words, each with all that there is then: the files in the rig's folder, what the
// sign-in's own has, and the entries in the storage
const ENDS = {
  kept: (signIn) => ({ files: ['file', 'record'], file: keptOf(signIn), entries: [signIn] }),
  // "The keeper takes the token out of the file and leaves kept_by […] It keeps its entry and tries again"
  refused: (signIn) => ({ files: ['file', 'record'], file: refusedForm(keptOf(signIn)), entries: [signIn] }),
  // "When in doubt, the file […] It then leaves that file alone until VS Code's next start", by its record
  leftAlone: (signIn) => ({ files: ['file', 'record'], file: signIn, entries: [] }),
  // "the keeper puts every such sign-in back into its file"
  putBack: (signIn) => ({ files: ['file'], file: signIn, entries: [] }),
  // "Deleting the file, today's way to sign the tool out, still does that"
  signedOut: () => ({ files: [], file: null, entries: [] }),
};

/** Sees how the run ends: once every window has looked until nothing changes, and an hour later. */
async function endsWell(run) {
  const { rig, on, N, at, disk } = run, { service } = rig;
  let window = disk ? startAgain(run) : rig;
  // What the window that has ended may have left: its lock, and a record that it was writing, with nothing secret in
  // either. They go once a window has something to do. With no record, and the switch off or the user signed out, there
  // is nothing left to do, and they stay for good. The note allows that: "A lock older than 90 s is taken over".
  const atFirst = disk ? ['refresh.lock', 'record.json.tmp'] : [];
  const atLast = !run.record && (!on || run.out) ? atFirst : [];
  const endsAs = (end, signIn, left) => {
    const all = Object.entries(filesIn(rig.root)).map(([name, text]) => ({ name: nameOf(rig, name), text }));
    const files = all.map(({ name }) => name).filter((name) => !left.includes(name));
    assert.deepStrictEqual({ at, files, file: window.read(), entries: signInsIn(rig.secrets.map) }, { at, ...end(signIn) });
    for (const { name, text } of all) if (name !== 'file') assert.doesNotMatch(text, /access-|long-/, `${at}: ${name} has a token`);
    if (end === ENDS.kept) assert.ok(service.works(signIn.access_token), `${at}: the file's token has ended`);
  };
  // the good sign-in that is there, as the service gave it
  const good = () => {
    const signIn = window.entry() || window.read() || {};
    assert.ok(isGood(run, signIn), `${at}: the service takes none that is there`);
    return service.find(signIn.refresh_token).signIn;
  };

  await untilQuiet(window);
  if (run.out) return endsAs(ENDS.signedOut, null, atLast);
  if (on && window.record()?.leftAlone) {
    // so it was when this happened, or this is the one that is in doubt
    assert.ok(run.isLeftAlone || service.state.doubted.includes(window.read().refresh_token), `${at}: it is left alone for no reason`);
    endsAs(ENDS.leftAlone, N || good(), atFirst);
    window = window.restart();
    await untilQuiet(window);
  }
  // refused where that was the service's last answer, as the next try is still to come
  endsAs(!on ? ENDS.putBack : service.state.last === 'refused' && !N ? ENDS.refused : ENDS.kept, N || good(), atFirst);

  // By now the service refuses an older one, and where a window has asked with such a one, the newer ones too
  rig.mend();
  window.clock.skip(60 * MINUTE);
  await untilQuiet(window);
  endsAs(on ? ENDS.kept : ENDS.putBack, good(), atLast);
}

/** Does the job in a rig of its own, with the event right after its k-th effect. False when it has fewer than that. */
async function tryAt(t, job, event, k) {
  const rig = await ready(job), logged = said.length;
  const run = {
    rig,
    at: '',               // when it happened
    on: !job.off,         // the switch
    N: null,              // the new sign-in that has come
    out: false,           // the user has signed out
    disk: null,           // what the disk has of the secrets, where VS Code has ended
    record: null,         // the record, right after it happened
    isLeftAlone: false,   // by that record or the one that was about to replace it, the file is left alone
    wrong: [],            // what check() found
  };
  run.effects = onEffects(t, rig, (n, name) => {
    try {
      if (n === k) {
        run.at = `after effect ${k}, ${name}`;
        event(run);
        run.record = rig.record();
        run.isLeftAlone = Object.values(filesIn(rig.root)).some((text) => text.includes('"leftAlone":{'));
      }
      check(run, name);
    } catch (e) { run.wrong.push(e); }   // the keeper would take it for an error of its own call
  });
  if (job.off) rig.turn(false);
  await rig.clock.run(job.off ? rig.keeper.jobs.get(rig.file()) : rig.keeper.look());
  run.effects.stop();
  rig.finishes();   // the other program, whatever has become of the keeper
  assert.deepStrictEqual(run.wrong, [], run.at || 'though nothing happened to it');
  if (!run.at) {
    assert.strictEqual(run.effects.order(), job.order);   // nothing happened to it, so it did what it is here for
    return false;
  }
  await endsWell(run);
  assert.deepStrictEqual(said.slice(logged).filter((line) => line.includes('signed out')), [], run.at);
  return true;
}

for (const [what, event] of Object.entries(EVENTS)) {
  for (const [name, job] of Object.entries(JOBS)) {
    test(`${what} after each effect: ${name}`, async (t) => {
      // Two things that nobody has to wait for here: a lock that is taken is asked for again after 200 ms by the real
      // clock, and a file is written through to the disk, which only matters when the computer itself goes off
      const { setTimeout: later } = globalThis;
      t.mock.method(globalThis, 'setTimeout', (fn) => later(fn, 1));
      t.mock.method(fs, 'fsyncSync', () => {});
      let k = 1;
      while (await tryAt(t, job, event, k)) k++;
    });
  }
}

// --- the log, after all the others

test('no line of any window holds a token', () => {
  assert.ok(said.includes('Jira: its sign-in has been renewed'), 'their lines are there');
  assert.deepStrictEqual(said.filter((line) => /access-|long-/.test(line)), []);
});
