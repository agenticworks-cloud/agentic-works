'use strict';
// A keeper with everything around it made up (src/keeper.js, note 140): a folder, VS Code's secrets in a Map, a clock
// of its own, and a service whose tokens are access-<n> and long-<n>. createRig() is one window of VS Code. window() is
// another one of the same start, and restart() the first one of the next start, on the same folder, secrets, service
// and time.
//
// What a keeper changes can be counted, or be made to fail, from outside: it changes files through node:fs and secrets
// through rig.secrets.store and .delete, and what the service gives comes from rig.service.renew. Each of these is
// looked up at every call.
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { fileKey } = require('../../src/keptFile');
const { createKeeperStorage } = require('../../src/keeperStorage');
const { createRecords } = require('../../src/keeperRules');
const { Keeper } = require('../../src/keeper');

const APP = 'Acme Works';
const ID = '0123456789abcdef';   // the storage's, in a rig that isn't told otherwise
const COMMAND_MS = 300;          // what the renew command takes
const PREFIX = 'agenticWorks.signIns.';
const FILES = { Jira: 'jira.json', 'Microsoft 365': 'microsoft.json' };
const said = [];                 // each line that the keeper of any rig logged
// How often a keeper may ask the clock for a sleep or a timer while a test waits for it once. No test needs a tenth of
// that, and one that goes on for ever soon comes to it.
const MOST_ASKED = 1000;

/**
 * Time that stands still until something is waited for. `run(promise)` moves it on, from one sleep to the next, until
 * the promise is settled; `pass(ms)` moves it on by that much, and `skip(ms)` does with nothing running, as while the
 * computer sleeps. The locks go by the real clock, so it makes none old. What is due already always goes before the
 * time moves. `during(ms, fn)` runs fn halfway through the next sleep(ms). run() and pass() throw where the keeper goes
 * on for ever, which `isEndless` then says too.
 */
function createClock(now) {
  const waiting = new Set();   // sleeps and timers: { at, go, every }
  const inside = [];           // during()'s: { ms, fn }
  let asked = 0;               // how many it was asked for since run() or pass() began
  const isEndless = () => asked > MOST_ASKED;
  const settle = async () => {
    for (let i = 0; i < 3; i++) await new Promise(setImmediate);
    if (isEndless()) throw new Error(`the keeper goes on for ever: it has asked the clock more than ${MOST_ASKED} times`);
  };
  const add = (ms, go) => {
    asked++;
    const one = { at: now + ms, go: () => { waiting.delete(one); go(); } };
    waiting.add(one);
  };
  // goes on to the first thing that is due by `until`; false when there is none
  const step = (until) => {
    const [due] = [...waiting].filter((w) => w.at <= until).sort((a, b) => a.at - b.at);
    if (due) { now = Math.max(now, due.at); due.go(); }
    return Boolean(due);
  };
  return {
    now: () => now,
    sleep: (ms) => new Promise((resolve) => {
      const i = inside.findIndex((h) => h.ms === ms);
      if (i >= 0) add(ms / 2, inside.splice(i, 1)[0].fn);
      add(ms, resolve);
    }),
    every(ms, fn) {
      asked++;
      const timer = { every: true, at: now + ms, go() { timer.at = now + ms; fn(); } };
      waiting.add(timer);
      return { dispose: () => { waiting.delete(timer); } };
    },
    timers: () => [...waiting].filter((w) => w.every).length,
    isEndless,
    during(ms, fn) { inside.push({ ms, fn }); },
    skip(ms) { now += ms; },
    async pass(ms) {
      const until = now + ms;
      asked = 0;
      do await settle(); while (step(until));
      now = until;
    },
    async run(promise) {
      let settled = false;
      const end = () => { settled = true; };
      promise.then(end, end);
      asked = 0;
      for (let idle = 0; ; idle++) {
        await settle();
        if (settled) return promise;
        const sleeps = [...waiting].filter((w) => !w.every).map((w) => w.at);
        if (sleeps.length) { step(Math.min(...sleeps)); idle = 0; continue; }
        // nothing on this clock: a lock that another window holds is asked for again in real time
        if (idle > 2000) throw new Error('it waits for something that never comes');
        await new Promise((r) => { setTimeout(r, 5); });
      }
    },
  };
}

/**
 * A service as strict as the strictest one we know. Once it has given the next long-lived token, it takes the one
 * before for 10 minutes more; when that one comes later than that, it refuses the whole sign-in from then on, the newer
 * ones too. `state` is all it knows, for a window in another process to go on with (keeperWindow.js):
 *
 *   given    each sign-in it gave: { signIn, first, until }, `first` being the number of the user's own that it goes
 *            back to, and `until` when its long-lived token ends, null while it is the newest
 *   ended    the `first` of each that it takes no more
 *   odd      what the next renewal comes to: 'refused', as some refusals pass, or 'broken', a command that fails and
 *            prints the renewed sign-in all the same; null for one that works
 *   last     how the last renewal went, null before the first
 *   doubted  the long-lived tokens in doubt: those that a broken command gave, and what a test adds
 */
function createService(now, state = { given: [], ended: [], odd: null, last: null, doubted: [] }) {
  const find = (long) => state.given.find(({ signIn }) => signIn.refresh_token === long);
  const give = (rest, first) => {
    const n = state.given.length + 1;
    const signIn = { ...rest, access_token: `access-${n}`, refresh_token: `long-${n}`, expires_at: Math.floor(now() / 1000) + service.life };
    state.given.push({ signIn, first: first || n, until: null });
    return signIn;
  };
  const answerTo = (signIn) => {
    const one = find(signIn.refresh_token), takes = service.takes(signIn.refresh_token);
    if (one && !takes) state.ended.push(one.first);
    if (!takes || state.odd === 'refused') return { how: 'refused' };
    const given = give(signIn, one.first);
    if (one.until === null) one.until = now() + 600e3;
    if (state.odd !== 'broken') return { how: 'renewed', signIn: given };
    state.doubted.push(given.refresh_token);
    return { how: 'broken', why: 'exit code 1', signIn: given };
  };
  const service = {
    state,
    find,
    life: 3600,   // of an hour's token, in seconds
    runs: [],     // each run of the renew command: { at, argv, signIn, answer }
    /** Whether it takes a long-lived token, and whether an hour's token works. */
    takes(long) {
      const one = find(long);
      return Boolean(one) && !state.ended.includes(one.first) && (one.until === null || now() <= one.until);
    },
    works: (access) => state.given.some(({ signIn }) => signIn.access_token === access && now() < signIn.expires_at * 1000),
    /** A new sign-in of the user's. */
    signIn: () => give({ token_type: 'Bearer', cloud_id: 'c' }),
    /** What the renew command answers. */
    renew(signIn) {
      const answer = answerTo(signIn);
      Object.assign(state, { odd: null, last: answer.how });
      return answer;
    },
  };
  return service;
}

/** VS Code's SecretStorage on a Map, which all windows share. */
const createSecrets = () => {
  const map = new Map();
  return {
    map,
    get: async (key) => map.get(key),
    store: async (key, value) => { map.set(key, value); },
    delete: async (key) => { map.delete(key); },
  };
};

/** Where things are in a rig's folder: the tools' files, the records, and the places of a file's locks. */
const placesIn = (root) => ({
  file: (name = 'Jira') => path.join(root, 'acme', FILES[name]),
  dir: path.join(root, 'sign-ins'),
  locks: (at) => [{ dir: path.join(root, 'locks', fileKey(at)), make: true }],
});

/** Every file in a rig's folder, with its text. */
const filesIn = (root) => Object.fromEntries(fs.readdirSync(root, { recursive: true }).sort()
  .filter((name) => fs.statSync(path.join(root, name)).isFile()).map((name) => [name, fs.readFileSync(path.join(root, name), 'utf8')]));

function openWindow(world, { start = world.start, names = ['Jira'], keyring = 'open', nowhere = false } = {}) {
  const { root, secrets, service, clock } = world;   // the clock of its start: after a restart() it stands still
  const { file, dir, locks } = placesIn(root);
  const key = (name) => PREFIX + fileKey(file(name));
  const records = createRecords(dir);
  // The secrets, as they are at each call. A keeper that goes on for ever gets no answer any more: where it only asks,
  // again and again and with no wait between, nothing else would ever have a turn, nor the clock one to say so
  const answer = (name) => (...args) => (clock.isEndless() ? new Promise(() => {}) : secrets[name](...args));
  const answers = { get: answer('get'), store: answer('store'), delete: answer('delete') };
  const storage = nowhere ? null : createKeeperStorage({ secrets: answers, dir, start, askKeyring: async () => keyring });
  const rig = {
    root, secrets, service, clock, storage, records, file, start,
    log: [],
    fits: async () => '',
    /** The places of a file's locks. */
    places: locks,
    /** The user, or a tool, writes the file, as its owner's alone: a sign-in, or any text. */
    put(data, name) {
      fs.mkdirSync(path.dirname(file()), { recursive: true });
      fs.writeFileSync(file(name), typeof data === 'string' ? data : JSON.stringify(data), { mode: 0o600 });
    },
    /** What the file has, null when there is none. */
    read: (name) => (fs.existsSync(file(name)) ? JSON.parse(fs.readFileSync(file(name), 'utf8')) : null),
    /** The sign-in in the storage, null when there is none. */
    entry: (name) => (secrets.map.has(key(name)) ? JSON.parse(secrets.map.get(key(name))).signIn : null),
    /** Another window stores one. */
    store: (signIn, name) => { secrets.map.set(key(name), JSON.stringify({ file: file(name), signIn })); },
    record: (name) => records.read(file(name)),
    lock: (name) => path.join(locks(file(name))[0].dir, 'refresh.lock'),
    /** The switch, one for all windows. This one hears of it at once, or when `soon` calls what it is given. */
    turn(on, soon = (hear) => { hear(); }) { world.on = on; soon(() => { rig.keeper.changed(); }); },
    look: () => clock.run(rig.keeper.look()),
    renew: (ask, name) => clock.run(rig.keeper.renew(file(name), ask)),
    window: (options) => openWindow(world, { start, ...options }),
    restart(options) {
      world.start = String(Number(world.start) + 1);
      world.clock = createClock(world.clock.now());
      return openWindow(world, options);
    },
  };
  rig.keeper = new Keeper({
    // a company file may write a path in more than one way
    named: names.map((name) => ({ id: FILES[name], name, file: `${root}/acme/../acme/${FILES[name]}`, renew: ['/acme/renew', name], from: '' })),
    isOn: () => world.on,
    storage,
    records,
    locksOf: (at) => rig.places(at),
    renewWith: async (argv, signIn) => {
      const run = { at: clock.now(), argv, signIn };
      service.runs.push(run);
      await clock.sleep(COMMAND_MS);
      run.answer = await service.renew(signIn);
      return run.answer;
    },
    fits: (item) => rig.fits(item),
    start,
    app: APP,
    clock,
    log: (line) => { rig.log.push(line); said.push(line); },
  });
  return rig;
}

/**
 * A window of VS Code with nothing kept yet. `mark`: the id of the mark that an earlier start left, null for none;
 * `on`: the switch; `now`: when its clock starts; `names`: the tools whose files the company file names; `keyring`:
 * what the keyring answers; `nowhere`: in a window the keeper can't work in.
 */
function createRig({ mark = ID, on = true, now = 1_800_000_000_000, ...options } = {}) {
  const world = { root: fs.mkdtempSync(path.join(os.tmpdir(), 'keeper-')), start: '101', on, clock: createClock(now), secrets: createSecrets() };
  world.service = createService(() => world.clock.now());
  if (mark) world.secrets.map.set(`${PREFIX}mark`, JSON.stringify({ id: mark, start: '' }));
  return openWindow(world, options);
}

module.exports = { createRig, createClock, createService, placesIn, filesIn, said, APP, ID, COMMAND_MS };
