'use strict';
// A window of VS Code in a process of its own, for keeperTogether.test.js: the keeper (src/keeper.js, note 140) as the
// extension will make it, in the folder of a rig (keeperRig.js). VS Code's secrets and the service are in two files
// there: save() writes them for it, and load() takes back what it has made of them. It says what it does as lines on
// its stdout, and never a token.
//
//   node keeperWindow.js <folder> look <start>
//     looks once, by the real clock, with the real locks and the real way to run the company's command
//   node keeperWindow.js <folder> renew
//     is that command: it takes 300 ms, asks the service, and notes both that it runs and that it has the answer
//   node keeperWindow.js <folder> meanwhile <start> <now> <on | off>
//     looks until nothing changes, with the switch on or off, by a clock of its own that starts at <now>: what another
//     window does while the test's own stands still
//
// hold() makes each of them wait at one place, until letGo(): a window that wants the `lock`, before it asks for it, or
// the `command`, before it asks the service. So a test can have something else happen first, however busy the computer
// is. All of them end after a minute at the latest, also when nobody waits for them any more.
const fs = require('node:fs');
const path = require('node:path');
const { Keeper } = require('../../src/keeper');
const { createRecords } = require('../../src/keeperRules');
const { createKeeperStorage } = require('../../src/keeperStorage');
const { renewWith } = require('../../src/renewCommand');
const { createClock, createService, placesIn, filesIn, APP, COMMAND_MS } = require('./keeperRig');

const SECRETS = 'secrets.json', SERVICE = 'service.json', NOTES = 'notes';
const LAST_MS = 60e3;

const read = (root, name) => JSON.parse(fs.readFileSync(path.join(root, name), 'utf8'));
// replaced whole, as other processes read it at any moment
const write = (root, name, value) => {
  const to = path.join(root, name);
  fs.writeFileSync(`${to}.${process.pid}`, JSON.stringify(value));
  fs.renameSync(`${to}.${process.pid}`, to);
};

/** VS Code's secrets and the service of a rig, as files in its folder. */
function save({ root, secrets, service }) {
  write(root, SECRETS, [...secrets.map]);
  write(root, SERVICE, service.state);
}

/** What the files have by now, back in the rig; the files go. */
function load({ root, secrets, service }) {
  secrets.map.clear();
  for (const [key, value] of read(root, SECRETS)) secrets.map.set(key, value);
  Object.assign(service.state, read(root, SERVICE));
  for (const name of [SECRETS, SERVICE]) fs.rmSync(path.join(root, name));
}

/** What the command has noted: `runs` and `has the answer`, for each time that it ran. */
function notesIn({ root }) {
  const at = path.join(root, NOTES);
  return fs.existsSync(at) ? fs.readFileSync(at, 'utf8').split('\n').filter(Boolean) : [];
}

const holdAt = (root, place) => path.join(root, `hold.${place}`);
const hold = ({ root }, place) => { fs.writeFileSync(holdAt(root, place), ''); };
const letGo = ({ root }, place) => { fs.rmSync(holdAt(root, place)); };

// --- in the process of its own

const say = (line) => { fs.writeSync(1, `${line}\n`); };   // it is out before the process waits, or is stopped
const pause = (ms) => new Promise((resolve) => { setTimeout(resolve, ms); });

/** The whole process stands still while it is held there: locksOf() has to answer at once, so it can't await. */
function standAt(root, place) {
  const one = new Int32Array(new SharedArrayBuffer(4));
  for (const end = Date.now() + LAST_MS; fs.existsSync(holdAt(root, place)) && Date.now() < end;) Atomics.wait(one, 0, 0, 10);
}

/** What the service answers, whose state is in the file. */
function ask(root, now, signIn) {
  const service = createService(now, read(root, SERVICE)), answer = service.renew(signIn);
  write(root, SERVICE, service.state);
  return answer;
}

/**
 * VS Code's SecretStorage on the file, which every call reads anew. As in VS Code, what is read comes in a turn of its
 * own: else a keeper that goes on for ever would leave none to the clock that says so, nor to what ends this process.
 */
function secretsIn(root) {
  const change = (act) => { const map = new Map(read(root, SECRETS)); act(map); write(root, SECRETS, [...map]); };
  return {
    get: async (key) => { await new Promise(setImmediate); return new Map(read(root, SECRETS)).get(key); },
    store: async (key, value) => { say('stores a secret'); change((map) => map.set(key, value)); },
    delete: async (key) => { say('deletes a secret'); change((map) => map.delete(key)); },
  };
}

/** The keeper, with all that it is given. */
function keeperIn(root, start, on, clock, renewBy) {
  const { file, dir, locks } = placesIn(root);
  return new Keeper({
    named: [{ id: 'acme-jira', name: 'Jira', file: file(), renew: [process.execPath, __filename, root, 'renew'], from: '' }],
    isOn: () => on,
    storage: createKeeperStorage({ secrets: secretsIn(root), dir, start, askKeyring: null }),   // as on a Mac
    records: createRecords(dir),
    locksOf: (at) => { say('wants the lock'); standAt(root, 'lock'); return locks(at); },
    renewWith: renewBy,
    fits: async () => '',
    start,
    app: APP,
    clock,
    log: say,
  });
}

const tasks = {
  async look(root, start) {
    const clock = {
      now: Date.now,
      sleep: pause,
      // it keeps no process waiting: this one ends with its look
      every: (ms, fn) => { const timer = setInterval(fn, ms).unref(); return { dispose: () => clearInterval(timer) }; },
    };
    await keeperIn(root, start, true, clock, renewWith).look();
  },
  async renew(root) {
    let signIn = '';
    for await (const part of process.stdin) signIn += part;
    const note = (line) => fs.appendFileSync(path.join(root, NOTES), `${line}\n`);
    note('runs');
    await pause(COMMAND_MS);
    standAt(root, 'command');
    const answer = ask(root, Date.now, JSON.parse(signIn));
    if (answer.signIn) process.stdout.write(JSON.stringify(answer.signIn));
    process.exitCode = { renewed: 0, broken: 1, refused: 2 }[answer.how];
    note('has the answer');
  },
  async meanwhile(root, start, now, on) {
    // a lock that is taken is asked for again after 200 ms by the real clock, which nobody has to wait for here
    const { setTimeout: later } = globalThis;
    globalThis.setTimeout = (fn) => later(fn, 1);
    const clock = createClock(Number(now));
    const renewBy = async (argv, signIn) => { await clock.sleep(COMMAND_MS); return ask(root, clock.now, signIn); };
    const keeper = keeperIn(root, start, on === 'on', clock, renewBy);
    const seen = () => JSON.stringify(filesIn(root));
    for (let before = null, after = seen(); before !== after; [before, after] = [after, seen()]) await clock.run(keeper.look());
  },
};

if (require.main === module) {
  const [root, task, ...rest] = process.argv.slice(2);
  setTimeout(() => process.exit(1), LAST_MS).unref();
  tasks[task](root, ...rest);
}

module.exports = { WINDOW: __filename, save, load, notesIn, hold, letGo };
