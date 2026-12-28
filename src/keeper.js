'use strict';
// The keeper of a company's sign-ins (docs/notes/140-sign-ins.kept-in-vs-code.md, "How it works"). It takes the
// long-lived token out of a sign-in's file, keeps the whole sign-in in VS Code's storage (its entry there), renews it,
// and puts it back when the switch goes off.
//
// What must never happen is that no copy is left of a long-lived token which the service still takes. So the newest
// sign-in is written to its next place before it goes from its last one, and whatever ends in between, the next look
// goes on from what is there. In this order:
//
//   taking over    the record, the entry, 5 s, the file
//   renewing       the entry, 1 s, the file, the record
//   putting back   the file, the entry, 1 s, the record
//   refused        the file, the record
//
// Where a sign-in can't be kept, it goes whole into its file. The user, a tool, another window or the switch may change
// anything while the keeper waits, so it looks again after each wait, and a sign-in that has come into the file
// meanwhile always wins. Nothing that is logged or shown holds a token, nor an error's own words, which may quote one.
const path = require('node:path');
const { isDeepStrictEqual } = require('node:util');
const { takeLocks, holdsLocks, releaseLocks } = require('../parts/jira/src/refreshLock');
const { readSignIn, endsAt, wholeOf, keptForm, refusedForm, signedOutForm, replaceFile, dropLeftover } = require('./keptFile');
const { nextTry, isDue, hasIt, isLeftAlone, decide } = require('./keeperRules');

const LOOK_MS = 10e3;
// VS Code writes its storage to disk a moment after it says that a secret is stored, or gone
const STORED_MS = 5e3;    // before the long-lived token goes from the file, the only other place that has it
const ON_DISK_MS = 1e3;   // before a renewed token goes into the file, and before the record of a deleted entry goes
const ANSWER_MS = 20e3;   // the longest wait for the storage: VS Code may wait minutes for the keyring's password
const STOP_MS = 4e3;      // the longest VS Code's quitting waits for a renewal; it gives an extension 5 s
const ROUNDS = 5;         // the most a job does before it leaves the rest to the next look

const NOT_STORED = "VS Code's storage didn't keep it";
const CANT_WRITE = "its file can't be written";
const NO_END = "its sign-in doesn't say when it ends";
const REWRITTEN = 'another program has rewritten its file';

// How a step of a job ends: what is there by now is looked at again; or the job has ended, `unread` where the storage
// couldn't give the entry, `failed` where an error that nobody expected ended it
const AGAIN = 'again', DONE = 'done', UNREAD = 'unread', FAILED = 'failed';

const codeOf = (e) => (e && (e.code || e.name)) || 'no code';   // never its message, which may quote what is in a file

// The storage, where an answer about an entry that doesn't come in time is a failure like any other. Else a job would
// wait for ever, with renew() behind it, and a renewed sign-in might be this window's alone all that time.
const inTime = (storage, clock) => {
  const bounded = (name) => async (...args) => {
    let timer;
    const late = new Promise((_, reject) => {
      timer = clock.every(ANSWER_MS, () => { reject(Object.assign(new Error('no answer'), { code: 'ETIMEDOUT' })); });
    });
    try { return await Promise.race([storage[name](...args), late]); } finally { timer.dispose(); }
  };
  return Object.assign(Object.create(storage), { entry: bounded('entry'), keep: bounded('keep'), forget: bounded('forget') });
};

class Keeper {
  /**
   * @param {object} o
   *   named: [{ id, name, file, renew, from }], the sign-ins the company file says can be kept, `id` and `name` the
   *     server's
   *   isOn: () => boolean, the switch
   *   storage: createKeeperStorage's, or null where the keeper can't work: then it changes nothing
   *   records: createRecords'; locksOf: (file) => the places takeLocks takes; renewWith: renewCommand's
   *   fits: async (item) => '' or why its tool or its command can't do it yet
   *   start: VS Code's start, as the storage has it; app: what the user calls this program, for the file's kept_by
   *   clock: { now(), sleep(ms), every(ms, fn) => { dispose() } }; log: (line) => void
   */
  constructor({ named, isOn, storage, records, locksOf, renewWith, fits, start, app, clock, log }) {
    Object.assign(this, { isOn, records, locksOf, renewWith, fits, start, app, clock, log });
    this.storage = storage && inTime(storage, clock);
    this.named = new Map(named.map((item) => [path.resolve(item.file), item]));
    this.unnamed = new Set();    // files with a record that the company file doesn't name, for this window to put back
    this.jobs = new Map();       // file → its job, while it runs
    this.held = new Map();       // file → the locks that its job has taken
    this.whys = new Map();       // file → why it can't be taken over, when that is known before any try
    this.said = new Map();       // file → what the log has said of what is in its way
    this.listeners = new Set();
    this.told = null;            // the status they were told last; null once status() has given another since
    this.timer = null;
    this.finding = null;         // since when a look waits for the storage's state, while one does
    this.unread = null;          // UNREAD once a look couldn't get that state, or not within 20 s
    this.stopping = false;
    this.ends = new Set();       // what ends each wait that stop() cuts short
  }

  /** The window has started. Neither this nor changed() waits for the work it starts. */
  begin() {
    this._addUnnamed();
    this.look();
  }

  /** The switch has been turned on or off. */
  changed() {
    if (!this.isOn()) this._addUnnamed();
    this.look();
  }

  // A file that is kept and no longer named is put back at the start of a window and when the switch goes off, and when
  // a part asks for it; every look leaves it alone. A window reads the company file only as it starts, and one that was
  // open before the file was named would else undo for ever what a newer one does.
  _addUnnamed() {
    for (const { file } of this.records.all()) if (!this.named.has(file)) this.unnamed.add(file);
  }

  /** One look at every file, each side by side with the others. A file whose job still runs is passed over. */
  async look() {
    if (!this._watch()) return;
    if (this.storage.state() === null) {
      // VS Code may wait minutes for the keyring's password: one look waits with it, and the others see for how long
      if (this.finding !== null) {
        const waited = Math.abs(this.clock.now() - this.finding);   // the clock may have been set back since
        if (waited >= ANSWER_MS) this._cantFind('ETIMEDOUT');
        return;
      }
      this.finding = this.clock.now();
      try {
        await this.storage.find();
        if (this.unread) this._tell();   // that it answers: at once, and not only as a job ends
      } catch (e) { this._cantFind(codeOf(e)); }
      this.finding = null;
    }
    const files = [...this.named.keys(), ...this.unnamed].filter((file) => !this.jobs.has(file));
    await Promise.all(files.map((file) => this._start(file, {})));
  }

  _cantFind(code) {
    this.unread = UNREAD;
    this._inTheWay(null, `VS Code's storage can't be read now (${code})`);
    this._tell();
  }

  /**
   * A part asks for a token: its file's has ended, or the service has refused it before its time, `refused` being that
   * token. `byUser`: the user asked, and waits for no gap. Resolves once what is due has been tried, to `app`, the
   * file's kept_by.app, and to `how` it stands now:
   *
   *   none       the file isn't kept, or not any more
   *   elsewhere  another VS Code on this computer keeps it
   *   closed     it is kept here, and the keyring is closed, or still waits for its password
   *   unread     it is kept here, and the storage can't be read
   *   refused    the service refuses the sign-in
   *   offline    the last try didn't reach the service, or something here failed, such as writing the file
   *   fresh      no better token than the file's can be had now
   */
  async renew(file, { refused, byUser } = {}) {
    const at = path.resolve(file);
    let late = false, end = null;
    if (readSignIn(at).state === 'kept' && this._needed()) {
      if (this.storage.state() === null) {
        const answers = () => this.storage.find().then(() => false, () => false);
        late = await this._unlessStopping(() => Promise.race([answers(), this.clock.sleep(ANSWER_MS).then(() => true)]));
      }
      while (this.jobs.has(at) && !this.stopping) await this._unlessStopping(() => this.jobs.get(at));
      if (!this.named.has(at)) this.unnamed.add(at);
      end = await this._unlessStopping(() => this._start(at, { refused, byUser }));
    }
    return this._outcome(at, { refused, late, end });
  }

  /**
   * The window closes. Nothing new is begun, every wait ends, and what is under way comes to a safe end: a take-over is
   * given up, as the file has everything, and a renewed sign-in goes whole into the file, as what was just stored may
   * not be on the disk yet. Resolves within 4 s; a command that takes longer has its answer put away all the same.
   */
  async stop() {
    this.stopping = true;
    this._watch();
    for (const end of this.ends) end();
    // only while a job runs: for someone who never turns the switch on, no timer is to be set here either
    if (this.jobs.size) await Promise.race([Promise.all(this.jobs.values()), this.clock.sleep(STOP_MS)]);
  }

  // What `work` comes to, or undefined as soon as the window stops; then it isn't even begun. Each wait has a promise
  // of its own to end it: one for all of them would remember every wait for as long as the window is open.
  async _unlessStopping(work) {
    if (this.stopping) return undefined;
    let end;
    const stopped = new Promise((resolve) => { end = resolve; });
    this.ends.add(end);
    try { return await Promise.race([work(), stopped]); } finally { this.ends.delete(end); }
  }

  /**
   * Whether the file is kept by this VS Code's storage, as it is now or as it was before it was reset. With the switch
   * off and no record of the file it isn't, whatever it holds, and then nobody looks at it: a page may ask this for
   * every tool's file, and for someone who never turns the switch on nothing at all is to happen.
   */
  keptHere(file) {
    const at = path.resolve(file), record = this.records.read(at);
    return (this.isOn() || record !== null) && this._isOurs(readSignIn(at), record);
  }

  /**
   * For the line under the switch: the storage's state, the names of what is kept, and why the rest isn't. The state is
   * null before the first answer, and `unread` from when a look can't find it until one does.
   */
  status() {
    const kept = [], notKept = [];
    for (const [file, { name }] of this._needed() ? this.named : []) {
      const found = readSignIn(file), record = this.records.read(file);
      if (this._isOurs(found, record)) kept.push(name);
      const why = isLeftAlone(record, this.start) ? record.leftAlone.why : this.whys.get(file);
      if (found.state === 'whole' && why) notKept.push({ name, why });
    }
    const status = { state: this.storage ? this.storage.state() || this.unread : null, kept, notKept };
    // Whoever asks between two tellings may get a status that nobody was told of, as in the seconds while a new sign-in
    // is whole in its file. They have to hear of the next one, even if it is what all were told before.
    if (JSON.stringify(status) !== this.told) this.told = null;
    return status;
  }

  /** `fn` is called when what status() says has changed. */
  onDidChange(fn) {
    this.listeners.add(fn);
    return { dispose: () => { this.listeners.delete(fn); } };
  }

  // With the switch off, or nothing named, and nothing kept, there is nothing to do: no timer runs, and neither a file
  // nor the storage is looked at
  _needed() {
    return this.storage !== null && ((this.isOn() && this.named.size > 0) || this.records.all().length > 0);
  }

  // The timer runs only while it is needed, which is the answer
  _watch() {
    const needed = !this.stopping && this._needed();
    if (needed && !this.timer) this.timer = this.clock.every(LOOK_MS, () => { this.look(); });
    if (!needed && this.timer) { this.timer.dispose(); this.timer = null; }
    return needed;
  }

  _isOurs(found, record) {
    if (found.state !== 'kept') return false;
    const { id } = found.data.kept_by;
    return id === (this.storage && this.storage.id()) || (record !== null && id === record.id);
  }

  _outcome(file, { refused, late, end }) {
    const found = readSignIn(file), record = this.records.read(file);
    if (found.state !== 'kept') return { how: 'none', app: '' };
    const { kept_by: { app, id }, access_token: token } = found.data;
    const how = () => {
      if (!this._isOurs(found, record)) return 'elsewhere';
      if (late || (this.storage && this.storage.state() === 'closed')) return 'closed';
      if (end === UNREAD || !this.storage || this.storage.id() !== id) return 'unread';
      if (!token) return 'refused';
      const failed = end === FAILED || (record && record.retry && ['unreachable', 'file'].includes(record.retry.why));
      return failed && (isDue(found.data, this.clock.now()) || token === refused) ? 'offline' : 'fresh';
    };
    return { how: how(), app: typeof app === 'string' ? app : '' };
  }

  _tell() {
    const status = JSON.stringify(this.status());
    if (status === this.told) return;
    this.told = status;
    for (const fn of [...this.listeners]) { try { fn(); } catch (_) { /* a listener's failure is its own */ } }
  }

  // The log: what was done; and what is in the way, which every look may find again, once until something is done
  _did(file, line) {
    this.said.delete(file);
    this._say(file, line);
  }
  _inTheWay(file, line) {
    const said = this.said.get(file) || new Set();
    if (said.has(line)) return;
    this.said.set(file, said.add(line));
    this._say(file, line);
  }
  _say(file, line) {
    const item = this.named.get(file);
    try { this.log(file ? `${item ? item.name : file}: ${line}` : line); } catch (_) { /* its channel has been closed */ }
  }

  // Starts the file's job; no other of this window's may be running. An unexpected error ends the job, not the keeper.
  _start(file, ask) {
    const job = this._work(file, ask)
      .catch((e) => { this._inTheWay(file, `its sign-in can't be looked after now (${codeOf(e)})`); return FAILED; })
      .finally(() => {
        this.jobs.delete(file);
        if (!this.records.read(file)) this.unnamed.delete(file);   // it has been put back
        this._tell();
      });
    this.jobs.set(file, job);
    return job;
  }

  /**
   * A job: looks at the file, does what is due, and looks again until nothing is. The first look is without the lock,
   * as every window looks every 10 s, and the tool is asked without it too, as that may take long. After either of them
   * everything may have changed, so it looks again.
   */
  async _work(file, ask) {
    const item = this.named.get(file);
    let fits = false;
    try {
      for (let steps = 0; steps < ROUNDS;) {
        const seen = this._see(file, ask);
        if (seen.what === 'nothing') {
          // one that is kept, and whose record has gone: without it nobody would put the sign-in back
          if (!seen.record && this._isOurs(seen.found, null)) this._note(file, seen, {});
          return DONE;
        }
        if (seen.what === 'takeOver' && !(fits && endsAt(seen.found.data) !== null)) {
          this._letGo(file);
          const why = endsAt(seen.found.data) === null ? NO_END : await this._unlessStopping(() => this.fits(item));
          if (why) { this.whys.set(file, why); this._inTheWay(file, `its sign-in stays in its file: ${why}`); return DONE; }
          this.whys.delete(file);
          fits = true;
        } else if (!this.held.has(file)) {
          const held = await takeLocks(this.locksOf(file), { giveUp: () => this.stopping });
          if (!held) return DONE;   // the window stops
          this.held.set(file, held);
        } else {
          steps++;
          const end = await this._step(file, seen);
          if (end !== AGAIN) return end;
          if (!this._holds(file)) this._letGo(file);   // to be taken anew
        }
      }
      return DONE;
    } finally { this._letGo(file); }
  }

  // Whether the locks are still this job's, and then they are for 90 s more. Older ones, as after this computer has
  // slept, another window takes over, and it may have done anything since. So this is asked after a wait, right before
  // each step that could undo what that one has done.
  _holds(file) { return holdsLocks(this.held.get(file)); }
  _letGo(file) {
    releaseLocks(this.held.get(file) || []);
    this.held.delete(file);
  }

  _see(file, ask) {
    const found = readSignIn(file), record = this.records.read(file), id = this.storage.id();
    const what = decide({ ...ask, found, record, id, on: this.isOn(), named: this.named.has(file), start: this.start, now: this.clock.now() });
    // `id` is the one for its record, a kept file's own: with any other, the file would pass for another install's, and
    // its entry go
    return { found, record, what, id: found.state === 'kept' ? found.data.kept_by.id : id };
  }

  async _step(file, seen) {
    if (seen.what === 'takeOver') return this._takeOver(file, seen);
    if (seen.what === 'drop') return this._drop(file);
    let entry;   // the others begin with it
    try { entry = await this.storage.entry(file); } catch (e) {
      this._inTheWay(file, `its entry in VS Code's storage can't be read now (${codeOf(e)})`);
      return UNREAD;
    }
    if (this.stopping) return DONE;
    // The answer may be an old one, and a service may end the whole sign-in when a token that was renewed long ago
    // comes back. And the locks have to last for the 60 s that a command may take.
    if (!this._holds(file)) return AGAIN;
    if (seen.what === 'rewritten') return this._rewritten(file, seen, entry);
    if (!entry) return this._lost(file, seen);
    if (seen.what === 'renew') return this._renew(file, seen, entry.signIn);
    return this._putBack(file, seen, entry.signIn, entry.signIn);   // also one whose storage lost only its mark
  }

  // Another program has written the file back without kept_by. With the entry's own token in it, it knew no better, and
  // the entry has the only long-lived one, which goes back beside it. The same where the last try couldn't write the
  // file, or found it half written: the entry may have a newer sign-in since, and the file the token of the one before.
  // With any other token, or where there is no entry, the file counts as it is. The entry took its time to answer, so
  // the file is read once more before the entry goes.
  _rewritten(file, seen, entry) {
    const { found, record } = seen, isBehind = record.retry?.why === 'file';
    if (entry && (isBehind || hasIt(found, entry.signIn))) return this._putBack(file, seen, entry.signIn, entry.signIn, REWRITTEN);
    return readSignIn(file).text === found.text ? this._drop(file) : AGAIN;
  }

  // The record first, so that the file is known as ours whatever comes; then the entry; and after 5 s the file, which
  // has everything until then. Another sign-in that has come into it by then is the one to take over.
  async _takeOver(file, { found, id }) {
    const signIn = wholeOf(found.data);
    this.records.write(file, { id, retry: null, leftAlone: null });
    // This makes the locks new for the 5 s: the first may be old by now, as the second had to be waited for. If another
    // window has taken it over, the entry may be a newer one.
    if (!this._holds(file)) return AGAIN;
    const back = await this._store(file, signIn, STORED_MS);
    if (this.stopping) return DONE;   // as it is: the file has everything, and the next start goes on from there
    if (!this.isOn() || !this._holds(file)) return AGAIN;
    if (!isDeepStrictEqual(back, signIn)) return this._leaveAlone(file, found.text, NOT_STORED);
    let text;
    try { text = replaceFile(file, this._keptForm(signIn), found.text); } catch (e) {
      return this._leaveAlone(file, found.text, CANT_WRITE);
    }
    if (text !== null) this._did(file, "its sign-in is kept in VS Code's storage now");
    return AGAIN;   // one whose token has ended is renewed at once
  }

  // The command gets the entry, the whole sign-in: the file has only its last token.
  async _renew(file, seen, given) {
    const token = seen.found.data.access_token;
    // Another window has renewed it, or the file couldn't be written then. Not for a file without a token: the service
    // has refused that very sign-in, whose own token may have most of its hour left.
    if (token && given.access_token !== token && !isDue(given, this.clock.now())) {
      return this._toFile(file, seen, this._keptForm(given), { retry: null }, 'its file has the newer token now');
    }
    return this._putAway(file, seen, given, await this.renewWith(this.named.get(file).renew, given));
  }

  // The command has ended, and what its answer comes to goes by what is there now: this computer may have slept
  // meanwhile, and another window have taken over the locks. An answer without a sign-in tells of `given` alone, which
  // may be an old one once the locks are no longer ours, so it is dropped then. Else the first of these that fits:
  //
  //   the entry has              the file has                         then
  //   another sign-in            anything                             look again: another window's newer one counts
  //   the answer's               the answer's                         look again: nothing is left to do
  //   `given`, or the answer's   kept here, its token being that of   the answer counts: _answered
  //                              `given`, the one it had, or none
  //   the same                   kept here, with any other token,     the answer counts, if it has a sign-in
  //                              while the locks are ours
  //   can't be read now          kept here, just as it was            the answer counts: _answered
  //   anything                   the answer's, whole                  look again: it needs no writing
  //   anything                   `given`, in any other form, its      the answer's goes into the file, whole
  //                              hour's token alone too
  //   anything                   half a text, as it is being written  the answer's is stored until it can be read, and
  //                                                                   the record says that the file is behind it
  //   anything                   a newer sign-in, or none             look again: nobody needs the answer
  //
  // An answer without a sign-in has nothing for the two before the last, and it looks again there too. The service
  // takes `given` only some minutes longer, or no more. Until the entry or the file has the renewed one, only this
  // window has it, so all this is done again where the file has changed once more. That ends once the file has it
  // whole. The hour's token alone wouldn't tell, as a service may give that of `given` once more.
  //
  // Any other token, while the locks are ours, is one of two. It is an older one where a tool has written the file back
  // from a copy. Or it is a newer one: a window that had lost the locks has put its renewed sign-in away, as that waits
  // for none, and the entry may tell of it a moment late. The answer's sign-in may go over either, as the service has
  // just given it; or the command has only printed back what it was given, which counts too, and is tried again by the
  // gaps where it is due still. An answer without one may not go over the newer one, so it looks again; where it was
  // the older one, the command is run once more.
  async _putAway(file, seen, given, answer) {
    const entry = await this._unlessStopping(() => this.storage.entry(file)).catch(() => null);
    const found = readSignIn(file), record = this.records.read(file), { signIn } = answer;
    const holds = this._holds(file);
    if (!signIn && !holds) return AGAIN;
    const isIn = (one) => isDeepStrictEqual(entry.signIn, one);
    if (entry && !isIn(given) && (!isIn(signIn) || hasIt(found, signIn))) return AGAIN;

    const { access_token: token } = found.data || {}, known = [given.access_token, seen.found.data.access_token];
    const isSame = entry ? (signIn && holds) || !token || known.includes(token) : found.text === seen.found.text;
    const counts = isSame && this._isOurs(found, record);
    if (counts || (signIn && hasIt(found, given) && !isDeepStrictEqual(found.data, signIn))) {
      const after = { ...seen, found, record };
      const why = found.state === 'bare' ? REWRITTEN : undefined;
      const end = counts ? await this._answered(file, after, given, answer) : await this._putBack(file, after, given, signIn, why);
      return end === AGAIN ? this._putAway(file, seen, given, answer) : end;
    }
    if (signIn && found.state === 'unread') {
      // The entry is known by its record, which another window may have dropped. And the record says, as after a try
      // that couldn't write the file, that the entry may be newer than the token which the file turns out to have
      this._note(file, seen, { retry: { why: 'file', step: 0, at: this.clock.now() } });
      await this.storage.keep(file, signIn);
    }
    return AGAIN;
  }

  // The file is still kept here, and `seen` is of after the command.
  _answered(file, seen, given, { how, why, signIn }) {
    switch (how) {
      case 'renewed':
        return this._renewed(file, seen, given, signIn);
      case 'refused':   // the entry stays, as some refusals pass
        return this._toFile(file, seen, refusedForm(seen.found.data), { retry: this._next(seen, 'refused') },
          'the service refuses its sign-in, so its file has no token now');
      case 'unreachable':
        this._inTheWay(file, `its sign-in can't be renewed now (its renew command: ${why})`);
        this._note(file, seen, { retry: this._next(seen, 'unreachable') });
        return DONE;
      default:
        return this._putBack(file, seen, given, signIn || given, `its renew command doesn't work (${why})`);
    }
  }

  // The entry first, and a second later the file: were it the other way round, a crash could leave the new token in the
  // file and the old sign-in on the disk, which the service no longer takes when that token ends.
  async _renewed(file, seen, given, signIn) {
    const back = await this._store(file, signIn, ON_DISK_MS);
    if (this.stopping) return this._putBack(file, seen, given, signIn);
    if (isDeepStrictEqual(back, signIn)) {
      const renewedAt = this.clock.now();
      const early = isDue(signIn, renewedAt);   // the clock is wrong, and the token is used all the same
      return this._toFile(file, seen, this._keptForm(signIn), { renewedAt, retry: early ? this._next(seen, 'clock') : null },
        early ? "its new token has ended or is about to, by this computer's clock" : 'its sign-in has been renewed');
    }
    if (back && !isDeepStrictEqual(back, given)) return AGAIN;   // another window's
    return this._putBack(file, seen, given, signIn, NOT_STORED);
  }

  // Stores a sign-in, waits, and reads it back: what the entry holds then, or undefined when that can't be known
  async _store(file, signIn, ms) {
    try {
      await this._unlessStopping(() => this.storage.keep(file, signIn));
      await this._unlessStopping(() => this.clock.sleep(ms));
      return (await this._unlessStopping(() => this.storage.entry(file)))?.signIn;
    } catch (e) { return undefined; }
  }

  _keptForm(signIn) { return keptForm(signIn, { app: this.app, id: this.storage.id() }); }

  // Puts what a try gave into the file, and then into the record. A newer sign-in that has come into the file stays. A
  // file that needs no writing is read once more, as it may have changed since: a window that has taken over the locks
  // may have put the old sign-in back.
  _toFile(file, seen, data, change, line) {
    const { found } = seen, isIn = isDeepStrictEqual(data, found.data);
    try { if (isIn ? readSignIn(file).text !== found.text : replaceFile(file, data, found.text) === null) return AGAIN; } catch (e) {
      return this._cantWrite(file, seen, e);
    }
    if (change.retry) this._inTheWay(file, line); else this._did(file, line);
    this._note(file, seen, change);
    return DONE;
  }

  // The whole sign-in into the file, and only then do the entry and the record go. It is the one `given` by the entry,
  // or a renewed one. With a `why` it is one in doubt, which stays in its file from now on.
  async _putBack(file, seen, given, signIn, why) {
    let text;
    try { text = replaceFile(file, signIn, seen.found.text); } catch (e) {
      // the entry still has the one before it; if a renewed one can't be stored either, that one is renewed once more
      if (signIn !== given) await this.storage.keep(file, signIn).catch(() => {});
      return this._cantWrite(file, seen, e);
    }
    if (text === null) return AGAIN;
    if (why) return this._leaveAlone(file, text, why);
    this._did(file, 'its sign-in is whole in its file again');
    return this._drop(file);
  }

  // The newest sign-in is in the entry, unless it is lost. The next try comes by the gaps, or at the next look where
  // the storage was reset.
  _cantWrite(file, seen, e) {
    this._inTheWay(file, `${CANT_WRITE} (${codeOf(e)})`);
    this._note(file, seen, { retry: this._next(seen, 'file') });
    return DONE;
  }

  // The file has the whole sign-in, its `text`, and keeps it, as today, until VS Code starts again: no try is due any
  // more. With other text it has a new one by now, or it was written though a network folder said that it couldn't be:
  // then the entry has the only long-lived token.
  async _leaveAlone(file, text, why) {
    const isSame = () => readSignIn(file).text === text;
    if (isSame()) await this._forget(file).catch(() => { /* the next one taken over is stored over it */ });
    if (!isSame()) return AGAIN;
    this.records.write(file, { retry: null, leftAlone: { start: this.start, why } });
    this._inTheWay(file, `its sign-in stays in its file: ${why}`);
    return DONE;
  }

  // The entry, and a second later the record. By it the entry is known, so one that can't be deleted now, or that a
  // crash brings back, goes at a later look. What a crash left of a writing may have the whole sign-in, so it too goes
  // before the record. It goes only while the locks are ours: else it may be what the window that has them is writing.
  // It can still be what one that had lost them is writing, as a renewed sign-in waits for no lock. Its rename fails
  // then, and that sign-in goes into the entry, with a record: the next look puts it right, or lets it go where the
  // file has the old one whole.
  async _drop(file) {
    try { await this._forget(file); } catch (e) {
      this._inTheWay(file, `its entry in VS Code's storage can't be deleted now (${codeOf(e)})`);
      return DONE;
    }
    await this._unlessStopping(() => this.clock.sleep(ON_DISK_MS));
    if (!this._holds(file)) return AGAIN;
    dropLeftover(file);
    this.records.drop(file);
    this._did(file, 'its sign-in is no longer kept here');
    return DONE;
  }

  // Another window that has the locks now may have taken the file over: the entry then has the only long-lived token.
  async _forget(file) { if (this._holds(file)) await this.storage.forget(file); }

  // The storage has no entry for the file, so that its sign-in is lost, and the file has to say so. But a path that is
  // neither named nor in a record is a link to a kept file, or a copy of one: its entry is there, under the file's own.
  _lost(file, seen) {
    const { found, record } = seen;
    if (!record && !this.named.has(file)) return UNREAD;
    try { if (replaceFile(file, signedOutForm(found.data), found.text) === null) return AGAIN; } catch (e) {
      return this._cantWrite(file, seen, e);
    }
    this.records.drop(file);
    this._did(file, "VS Code's storage no longer has its sign-in, so it is signed out");
    return DONE;
  }

  _next({ record }, why) { return nextTry(record && record.retry, why, this.clock.now()); }

  _note(file, { id }, change) { this.records.write(file, { id, ...change }); }
}

module.exports = { Keeper };
