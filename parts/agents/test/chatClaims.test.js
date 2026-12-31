'use strict';
// A window's claim on a conversation (note 225, src/chatClaims.js), in a throwaway folder: windows with made-up process
// numbers, and two real processes that take the same conversations at once.
// a run that stops before it prints 'CHATCLAIMS OK' fails: on a wait that never ends, with nothing left to keep it
// running, node stops, and with 0 unless this says otherwise
process.exitCode = 1;
require('../../../test/ownTemp');   // what this file makes in the temp folder goes as it ends
process.env.HOME = require('fs').mkdtempSync(require('path').join(require('os').tmpdir(), 'aw-claims-home-'));
const assert = require('assert');
const fs = require('fs'), os = require('os'), path = require('path');
const crypto = require('crypto');
const { fork } = require('child_process');
const { createChatClaims, UNJOINED_MS, WRITING_MS } = require('../src/chatClaims');
const { startOf } = require('../src/itemChats');

const DEAD = 999999999;
const IDS = Array.from({ length: 200 }, (_, i) => 'c' + i);

/** One of the two processes of `two windows at once`: in each round it is told of, it takes every id from the start. */
function child() {
  process.on('message', ({ dir, at }) => {
    const claims = createChatClaims({ dir, me: { pid: process.pid, window: 'works', how: 'desktop' } });
    while (Date.now() < at) { /* both start at the same moment */ }
    process.send({ ours: IDS.filter((id) => claims.take({ kind: 'claude', id, sid: 's' }).ours) });
  });
  process.send({});
}

const temp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'aw-claims-'));
const nameOf = (kind, id) => crypto.createHash('sha256').update(kind + ':' + id).digest('hex').slice(0, 24);

/** A folder of claims, a clock, processes that have gone, when each began where it isn't its own time, and windows on
 *  them. */
function world() {
  const dir = path.join(temp(), 'claims');
  const w = {
    dir, time: Date.now(), gone: new Set(), apart: new Set(), began: {}, logged: [],
    fileOf: (id, kind = 'claude') => path.join(dir, nameOf(kind, id)),
    read: (id) => JSON.parse(fs.readFileSync(w.fileOf(id), 'utf8')),
    /** A window of process `pid`, joined to every window whose number isn't in `apart`. */
    window(pid, { how = 'desktop', alive = (p) => !w.gone.has(p), folder = dir } = {}) {
      return createChatClaims({ dir: folder, me: { pid, window: 'works', how }, now: () => w.time, alive, startOf: (p) => w.began[p] ?? `its ${p}`,
        joined: (p) => !w.apart.has(p), log: (line) => w.logged.push(line) });
    },
  };
  return w;
}

const c1 = { kind: 'claude', id: 'c1', sid: 'tab-1' };
const by = (pid, how = 'desktop', sid = 'tab-1') => ({ pid, window: 'works', how, sid });
const NOBODY = { pid: 0, window: '', how: '', sid: '' };

/** Runs `run` with fs[name] replaced by what `make` returns for the real one. */
function during(name, make, run) {
  const real = fs[name];
  fs[name] = make(real);
  try { return run(); } finally { fs[name] = real; }
}
const failure = (code) => Object.assign(new Error(code), { code });
/** A full disk: a file is still opened and made, and nothing can be written in it. */
const fullDisk = (run) => during('writeFileSync', (real) => (file, data, options) => {
  if (typeof file !== 'number') real(file, '', options);
  throw failure('ENOSPC');
}, run);
const c2 = { kind: 'claude', id: 'c2', sid: 'tab-2' };
const OURS = { ours: true, had: false }, HAD = { ours: true, had: true };
/** A lock on a claim, held by process `pid`. */
const lockOn = (w, id, pid, n = 0) => fs.writeFileSync(w.fileOf(id) + '.lock' + n, JSON.stringify({ pid, at: w.time }));
const filesIn = (w) => fs.readdirSync(w.dir).sort();
const filesOf = (...ids) => ids.map((id) => nameOf('claude', id)).sort();

const tests = {
  'the times'() {
    assert.deepStrictEqual([UNJOINED_MS, WRITING_MS], [600000, 2000]);
  },

  'whether it was this window\'s already'() {
    const w = world(), a = w.window(11), b = w.window(22);
    assert.deepStrictEqual(a.take(c1), OURS);
    assert.deepStrictEqual(a.take(c1), HAD);
    assert.deepStrictEqual(w.window(11).take(c1), HAD, 'the file names this window');
    a.drop('tab-1');
    assert.deepStrictEqual(a.take(c1), OURS, 'given back since');
    fs.unlinkSync(w.fileOf('c1'));
    assert.deepStrictEqual(a.take(c1), OURS, 'its file is gone: another window had it');
    b.take(c2);
    w.gone.add(22);
    assert.deepStrictEqual(a.take(c2), OURS, 'another window\'s, which has gone');
  },

  'whether it was this window\'s, where it could not be written'() {
    const w = world(), a = w.window(11), b = w.window(22);
    fullDisk(() => {
      assert.deepStrictEqual(a.take(c1), OURS);
      assert.deepStrictEqual(a.take(c1), HAD);
      assert.deepStrictEqual(a.take(c2), OURS);
    });
    assert.deepStrictEqual(a.take(c1), HAD, 'written at last');
    b.take(c2);
    w.gone.add(22);
    fullDisk(() => assert.deepStrictEqual(a.take(c2), OURS, 'another window wrote it in between'));
    // the same, seen as the disk takes writes again
    const e1 = { kind: 'claude', id: 'e1', sid: 'tab-1' }, later = w.window(33);
    fullDisk(() => a.take(e1));
    later.take(e1);
    w.gone.add(33);
    assert.deepStrictEqual(a.take(e1), OURS);
    // never written, and a file that holds no claim in its place
    const f1 = { kind: 'claude', id: 'f1', sid: 'tab-1' };
    fullDisk(() => a.take(f1));
    fs.writeFileSync(w.fileOf('f1'), 'junk');
    w.time += 60000;
    assert.deepStrictEqual(a.take(f1), HAD);
  },

  'where a gone window\'s claim can\'t be written over'() {
    const w = world(), a = w.window(11), b = w.window(22);
    b.take(c1);
    w.gone.add(22);
    fullDisk(() => {
      assert.deepStrictEqual(a.take(c1), OURS);
      for (let i = 0; i < 3; i++) { w.time += 5000; assert.deepStrictEqual(a.take(c1), HAD); }
      assert.deepStrictEqual(a.refresh(), [], 'nobody has written it since');
      assert.deepStrictEqual(a.take(c1), HAD);
    });
    assert.deepStrictEqual(a.refresh(), []);
    assert.strictEqual(w.read('c1').pid, 11);
    assert.deepStrictEqual(a.take(c1), HAD);
  },

  'the claim left there can\'t be read for a moment'() {
    const w = world(), a = w.window(11), b = w.window(22);
    b.take(c1);
    w.gone.add(22);
    w.time += 60000;
    fullDisk(() => {
      a.take(c1);
      during('readFileSync', (real) => (file, ...rest) => {
        if (file === w.fileOf('c1')) throw failure('EMFILE');
        return real(file, ...rest);
      }, () => a.take(c1));
      assert.deepStrictEqual(a.take(c1), HAD);
    });
  },

  'a gone window\'s claim that can\'t be replaced'() {
    const w = world(), a = w.window(11), b = w.window(22);
    b.take(c1);
    w.gone.add(22);
    during('renameSync', () => () => { throw failure('EIO'); }, () => {
      assert.deepStrictEqual(a.take(c1), OURS);
      assert.deepStrictEqual(a.refresh(), [], 'it was never this window\'s in its file');
      assert.deepStrictEqual(a.take(c1), HAD);
    });
  },

  'a claim told as another\'s by take is not told again'() {
    const w = world(), a = w.window(11), b = w.window(22);
    a.take(c1);
    w.apart.add(11);
    w.time += 11 * 60000;
    b.take(c1);
    assert.strictEqual(a.take(c1).ours, false);
    assert.deepStrictEqual(a.refresh(), []);
  },

  'another window takes a claim never written as this one is about to'() {
    const w = world(), a = w.window(11), b = w.window(22);
    fs.mkdirSync(w.dir);
    fullDisk(() => a.take(c1));
    let taken = false;
    during('openSync', (real) => (file, ...rest) => {
      if (!taken && file === w.fileOf('c1')) { taken = true; b.take(c1); }
      return real(file, ...rest);
    }, () => assert.deepStrictEqual(a.refresh(), [c1]));
    assert.strictEqual(w.read('c1').pid, 22);
  },

  'another window has a claim never written only as this one asks for it'() {
    // it takes the claim as this window is about to, and gives it back once this one has read whose it is
    for (const ask of ['take', 'refresh']) {
      const w = world(), a = w.window(11), b = w.window(22), file = w.fileOf('c1');
      fs.mkdirSync(w.dir);
      fullDisk(() => a.take(c1));
      let taken = false, given = false;
      during('openSync', (real) => (f, ...rest) => {
        if (!taken && f === file) { taken = true; b.take(c1); }
        return real(f, ...rest);
      }, () => during('readFileSync', (real) => (f, ...rest) => {
        const text = real(f, ...rest);
        if (!given && f === file && taken) { given = true; b.drop('tab-1'); }
        return text;
      }, () => (ask === 'take' ? assert.deepStrictEqual(a.take(c1), { ours: false, by: by(22) }) : assert.deepStrictEqual(a.refresh(), [c1]))));
      assert.deepStrictEqual([given, a.take(c1)], [true, OURS], ask);
    }
  },

  'another window\'s claim come where this one could not write, and gone under the lock'() {
    const w = world(), a = w.window(11), b = w.window(22), file = w.fileOf('c1');
    fs.mkdirSync(w.dir);
    fullDisk(() => a.take(c1));
    b.take(c1);
    w.gone.add(22);
    during('openSync', (real) => (f, ...rest) => {
      if (f === file + '.lock0') fs.unlinkSync(file);
      return real(f, ...rest);
    }, () => assert.deepStrictEqual(a.take(c1), OURS, 'that window had it'));
  },

  'a claim made under this window\'s lock that its maker can\'t write'() {
    // the old claim goes, a third window makes its own, and removes it as this one looks whose it is
    const w = world(), old = w.window(11), a = w.window(22), file = w.fileOf('c1');
    old.take(c1);
    w.gone.add(11);
    during('openSync', (real) => (f, ...rest) => {
      if (f === file + '.lock0') fs.unlinkSync(file);
      if (f !== file || !fs.existsSync(file + '.lock0')) return real(f, ...rest);
      fs.closeSync(real(f, ...rest));
      try { return real(f, ...rest); } finally { fs.unlinkSync(file); }
    }, () => assert.deepStrictEqual(a.take(c1), { ours: false, by: NOBODY }));
  },

  'a claim that can\'t be written, whose file another window has replaced by then'() {
    // empty for over 2 s, it counted for nothing
    const w = world(), a = w.window(11), b = w.window(22);
    fs.mkdirSync(w.dir);
    let held = false;
    during('writeFileSync', (real) => (f, ...rest) => {
      if (held || typeof f !== 'number') return real(f, ...rest);
      held = true;
      w.time += 60000;
      assert.deepStrictEqual(b.take(c1), OURS);
      throw failure('ENOSPC');
    }, () => assert.deepStrictEqual(a.take(c1), { ours: false, by: by(22) }));
    assert.strictEqual(w.read('c1').pid, 22);
    assert.deepStrictEqual(a.refresh(), []);
    // its own empty file, where that can't be removed either, is no other window's
    const alone = world().window(11);
    during('unlinkSync', () => () => { throw failure('EPERM'); }, () => fullDisk(() => assert.deepStrictEqual(alone.take(c1), OURS)));
  },

  'a claim gone just before this window has its lock to write it again'() {
    const w = world(), a = w.window(11), file = w.fileOf('c1');
    a.take(c1);
    during('openSync', (real) => (f, ...rest) => {
      if (f === file + '.lock0') fs.unlinkSync(file);
      return real(f, ...rest);
    }, () => assert.deepStrictEqual(a.refresh(), [c1], 'another window may have had it'));
    assert.deepStrictEqual(filesIn(w), [], 'and it is not made again');
  },

  'another window\'s claim come where this one could not write'() {
    // what was there as this window took it, and what is there as it looks again
    const old = { pid: 22, window: 'works', how: 'desktop', sid: 's', at: 1000 };
    for (const [before, after] of [[null, { ...old, at: 2000 }], [old, { ...old, at: 2000 }], [old, { ...old, pid: 33 }], [old, null]]) {
      for (const ask of ['take', 'refresh']) {
        const w = world(), a = w.window(11), what = JSON.stringify([before, after, ask]);
        w.gone.add(22).add(33);
        fs.mkdirSync(w.dir);
        const put = (claim) => (claim ? fs.writeFileSync(w.fileOf('c1'), JSON.stringify(claim)) : fs.rmSync(w.fileOf('c1'), { force: true }));
        put(before);
        fullDisk(() => assert.deepStrictEqual(a.take(c1), OURS, what));
        put(after);
        if (ask === 'take') { assert.deepStrictEqual(a.take(c1), OURS, what); continue; }
        fullDisk(() => assert.deepStrictEqual(a.refresh(), [c1], what));
        assert.deepStrictEqual(a.refresh(), [], what);
        assert.deepStrictEqual(a.take(c1), OURS, what);
      }
    }
  },

  'a claim never written, while another window has its lock'() {
    const w = world(), a = w.window(11), b = w.window(22);
    b.take(c1);
    w.gone.add(22);
    fullDisk(() => a.take(c1));
    lockOn(w, 'c1', 33);
    assert.deepStrictEqual(a.refresh(), [], 'no other\'s claim has come there');
    fs.unlinkSync(w.fileOf('c1') + '.lock0');
    assert.deepStrictEqual(a.take(c1), HAD);
  },

  'a tab closed before its claim was ever written'() {
    const w = world(), a = w.window(11);
    fs.mkdirSync(w.dir);
    fullDisk(() => { a.take(c1); a.drop('tab-1'); });
    assert.deepStrictEqual(a.refresh(), []);
    assert.deepStrictEqual(filesIn(w), []);
  },

  'no file is left open'() {
    const w = world(), a = w.window(11), open = new Set();
    during('openSync', (real) => (...args) => { const fd = real(...args); open.add(fd); return fd; }, () =>
      during('closeSync', (real) => (fd) => { open.delete(fd); return real(fd); }, () => {
        a.take(c1);
        a.refresh();
        fullDisk(() => a.take(c2));
        a.dropAll();
      }));
    assert.strictEqual(open.size, 0);
  },

  'a claim\'s file gone under the lock, without it'() {
    // its maker, whose write failed, removes it after this window saw it, and a third window makes its own
    const w = world(), old = w.window(11), a = w.window(22), b = w.window(33);
    old.take(c1);
    w.gone.add(11);
    let removed = false, theirs = null;
    const third = (file) => { if (removed && !theirs && String(file).startsWith(w.fileOf('c1'))) { theirs = {}; theirs = b.take(c1); } };
    during('readFileSync', (read) => (file, ...rest) => {
      if (!removed && file === w.fileOf('c1') && fs.existsSync(file + '.lock0')) { removed = true; fs.unlinkSync(file); }
      return read(file, ...rest);
    }, () => during('openSync', (real) => (file, ...rest) => { third(file); return real(file, ...rest); }, () =>
      during('writeFileSync', (real) => (file, ...rest) => { third(file); return real(file, ...rest); }, () =>
        assert.deepStrictEqual(a.take(c1), { ours: false, by: by(33) }))));
    assert.deepStrictEqual(theirs, OURS);
    assert.strictEqual(w.read('c1').pid, 33);
  },

  'a claim that can\'t be read, on a full disk'() {
    const w = world(), a = w.window(11);
    a.take(c1);
    a.take(c2);
    const unread = (run) => during('readFileSync', (real) => (file, ...rest) => {
      if (file === w.fileOf('c1')) throw failure('EMFILE');
      return real(file, ...rest);
    }, run);
    // young, it is nobody's to tell, and it is not forgotten
    unread(() => assert.deepStrictEqual(a.take(c1), { ours: false, by: NOBODY }));
    w.time += 60000;
    unread(() => fullDisk(() => assert.strictEqual(a.take(c1).ours, true)));
    fs.unlinkSync(w.fileOf('c1'));
    assert.deepStrictEqual(a.refresh(), [c1], 'it was written, so gone is lost');
  },

  'a claim lost, taken again on a full disk'() {
    const w = world(), a = w.window(11);
    a.take(c1);
    fs.unlinkSync(w.fileOf('c1'));
    fullDisk(() => assert.deepStrictEqual(a.take(c1), OURS));
    assert.deepStrictEqual(a.refresh(), [], 'this window\'s again, never written');
    assert.strictEqual(w.read('c1').pid, 11);
  },

  'a claim given back is done with'() {
    const w = world(), a = w.window(11);
    a.take(c1);
    a.drop('tab-1');
    w.window(11).take(c1);
    a.refresh();
    a.dropAll();
    assert.ok(fs.existsSync(w.fileOf('c1')), 'the dropped claim is not looked after any more');
  },

  'a tab gives back what it has no more, and keeps the others'() {
    const w = world(), a = w.window(11), of = (kind, id, sid = 'tab-1') => ({ kind, id, sid });
    for (const x of [c1, of('claude', 'c9'), of('codex', 'c1'), c2]) a.take(x);
    a.drop('tab-1', ['claude:c9', 'codex:c1', 'claude:other']);
    assert.deepStrictEqual(filesIn(w), [nameOf('claude', 'c2'), nameOf('claude', 'c9'), nameOf('codex', 'c1')].sort());
    a.drop('tab-1', []);
    assert.deepStrictEqual(filesIn(w), filesOf('c2'));
  },

  'whether this window has it, as far as it knows'() {
    const w = world(), a = w.window(11), b = w.window(22), has = () => [a.has('claude', 'c1'), a.has('codex', 'c1'), a.has('claude', 'c2')];
    assert.deepStrictEqual(has(), [false, false, false]);
    a.take(c1);
    b.take(c2);
    a.take(c2);
    assert.deepStrictEqual(has(), [true, false, false], 'the other is refused');
    fullDisk(() => a.drop('tab-1'));
    assert.deepStrictEqual(has(), [false, false, false], 'it is being given back');
    b.drop('tab-2');
    fullDisk(() => a.take(c2));
    assert.deepStrictEqual(has(), [false, false, true], 'the chat goes on without its file');
  },

  'a claim lost is told of, whatever became of it'() {
    const w = world(), a = w.window(11), b = w.window(22);
    a.take(c1);
    a.take(c2);
    w.apart.add(11);
    w.time += 11 * 60000;
    b.take(c1);
    b.take(c2);
    b.drop('tab-1');     // one given back since
    w.gone.add(22);      // and one whose window has gone
    const theirs = fs.readFileSync(w.fileOf('c2'), 'utf8');
    assert.deepStrictEqual(a.refresh(), [c1, c2]);
    assert.deepStrictEqual(filesIn(w), filesOf('c2'), 'neither is written again');
    assert.strictEqual(fs.readFileSync(w.fileOf('c2'), 'utf8'), theirs);
    assert.deepStrictEqual(a.refresh(), []);
  },

  'a claim taken just before this window has its lock to write it again'() {
    const w = world(), a = w.window(11), b = w.window(22);
    a.take(c1);
    w.apart.add(11);
    w.time += 11 * 60000;
    let taken = false;
    during('openSync', (real) => (file, ...rest) => {
      if (!taken && file === w.fileOf('c1') + '.lock0') { taken = true; b.take(c1); }
      return real(file, ...rest);
    }, () => assert.deepStrictEqual(a.refresh(), [c1]));
    assert.strictEqual(w.read('c1').pid, 22);
  },

  'a claim never written stays this window\'s until another has it'() {
    const w = world(), a = w.window(11), b = w.window(22), old = w.window(33);
    old.take({ kind: 'claude', id: 'e1', sid: 's' });
    w.gone.add(33);
    fullDisk(() => {
      for (const c of [c1, c2, { kind: 'claude', id: 'e1', sid: 'tab-2' }]) a.take(c);
      assert.deepStrictEqual(a.refresh(), []);
    });
    b.take(c2);
    assert.deepStrictEqual(a.refresh(), [c2], 'another window has it');
    assert.deepStrictEqual([w.read('c1').pid, w.read('c2').pid, w.read('e1').pid], [11, 22, 11]);
    fs.unlinkSync(w.fileOf('c1'));
    assert.deepStrictEqual(a.refresh(), [c1], 'written once: gone is lost');
  },

  'a claim that can\'t be read for now is not lost'() {
    const w = world(), a = w.window(11);
    a.take(c1);
    during('readFileSync', (real) => (file, ...rest) => {
      if (file === w.fileOf('c1')) throw failure('EMFILE');
      return real(file, ...rest);
    }, () => {
      assert.deepStrictEqual(a.refresh(), []);
      a.drop('tab-1');
    });
    assert.ok(fs.existsSync(w.fileOf('c1')));
    a.refresh();
    assert.ok(!fs.existsSync(w.fileOf('c1')), 'given back when it can be read');
  },

  'a full disk leaves the claims as they are'() {
    const w = world(), a = w.window(11);
    a.take(c1);
    a.take(c2);
    const before = fs.readFileSync(w.fileOf('c1'), 'utf8');
    w.time += 60000;
    fullDisk(() => {
      for (let i = 0; i < 150; i++) assert.deepStrictEqual(a.refresh(), []);
      assert.deepStrictEqual(a.take(c1), HAD);
      assert.deepStrictEqual(a.take({ kind: 'claude', id: 'e1', sid: 'tab-9' }), OURS);
    });
    assert.deepStrictEqual(filesIn(w), filesOf('c1', 'c2'), 'no lock and no half-made file is left');
    assert.strictEqual(fs.readFileSync(w.fileOf('c1'), 'utf8'), before);
    assert.strictEqual(w.logged.length, 1);
    assert.match(w.logged[0], /ENOSPC/);
    assert.deepStrictEqual(a.refresh(), []);
    assert.strictEqual(w.read('c1').at, w.time);
  },

  'a claim that couldn\'t be given back is given back later'() {
    const w = world(), a = w.window(11), b = w.window(22);
    a.take(c1);
    fullDisk(() => a.drop('tab-1'));
    assert.deepStrictEqual(b.take(c1), { ours: false, by: by(11) });
    assert.deepStrictEqual(a.refresh(), []);
    assert.ok(!fs.existsSync(w.fileOf('c1')));
    assert.deepStrictEqual(b.take(c1), OURS);
    a.take(c2);
    const at = w.time;
    fullDisk(() => a.dropAll());
    w.time += 60000;
    during('unlinkSync', (real) => (file) => {
      if (file === w.fileOf('c2')) throw failure('EPERM');
      return real(file);
    }, () => assert.deepStrictEqual(a.refresh(), []));
    assert.strictEqual(w.read('c2').at, at, 'and not written again meanwhile');
    a.dropAll();
    assert.ok(!fs.existsSync(w.fileOf('c2')));
  },

  'another tab takes a claim that was being given back'() {
    const w = world(), a = w.window(11);
    a.take(c1);
    fullDisk(() => a.drop('tab-1'));
    assert.deepStrictEqual(a.take({ ...c1, sid: 'tab-2' }), HAD);
    assert.deepStrictEqual(a.refresh(), []);
    a.drop('tab-1');
    assert.strictEqual(w.read('c1').sid, 'tab-2');
    a.drop('tab-2');
    assert.ok(!fs.existsSync(w.fileOf('c1')));
  },

  'a claim lost while the disk is full is still told of'() {
    const w = world(), a = w.window(11), b = w.window(22);
    a.take(c1);
    w.apart.add(11);
    w.time += 11 * 60000;
    b.take(c1);
    fullDisk(() => assert.deepStrictEqual(a.refresh(), [c1]));
  },

  'a file that can\'t be opened is not removed'() {
    const w = world(), a = w.window(11), b = w.window(22);
    b.take(c1);
    during('openSync', (real) => (file, ...rest) => {
      if (file === w.fileOf('c1')) throw failure('EMFILE');
      return real(file, ...rest);
    }, () => a.take(c1));
    assert.strictEqual(w.read('c1').pid, 22);
  },

  'locks left behind don\'t use up the tries'() {
    const w = world(), a = w.window(11), b = w.window(22);
    a.take(c1);
    w.gone.add(11).add(33);
    for (let n = 0; n < 150; n++) lockOn(w, 'c1', 33, n);
    assert.deepStrictEqual(b.take(c1), OURS);
    assert.strictEqual(w.read('c1').pid, 22);
  },

  'a lock that stays another window\'s'() {
    const w = world(), a = w.window(11);
    a.take(c1);
    w.apart.add(11);
    lockOn(w, 'c1', 33);
    assert.deepStrictEqual(a.take(c1), HAD, 'nobody can take a claim this young');
    assert.deepStrictEqual(a.refresh(), []);
    w.time += 11 * 60000;
    lockOn(w, 'c1', 33);
    assert.deepStrictEqual(a.take(c1), { ours: false, by: NOBODY }, 'the other may be taking it');
    assert.deepStrictEqual(a.refresh(), [], 'but it has not yet');
    fs.unlinkSync(w.fileOf('c1') + '.lock0');
    assert.deepStrictEqual(a.refresh(), []);
    assert.strictEqual(w.read('c1').at, w.time);
  },

  'a lock is waited for'() {
    const w = world(), a = w.window(11), b = w.window(22);
    a.take(c1);
    w.gone.add(11);
    lockOn(w, 'c1', 33);
    let waits = 0;
    const real = Atomics.wait;
    Atomics.wait = (cells, index, value, ms) => {
      assert.ok(ms >= 1);
      if (++waits === 50) fs.unlinkSync(w.fileOf('c1') + '.lock0');
      return real(cells, index, value, ms);
    };
    try { assert.deepStrictEqual(b.take(c1), OURS); } finally { Atomics.wait = real; }
  },

  'a lock given back just as it is looked at is not passed by'() {
    const w = world(), a = w.window(11), b = w.window(22);
    a.take(c1);
    w.gone.add(11);
    lockOn(w, 'c1', 33);
    const locks = [];
    let gone = false;
    during('openSync', (open) => (file, ...rest) => {
      if (/\.lock\d+$/.test(file)) locks.push(path.extname(file));
      return open(file, ...rest);
    }, () => during('readFileSync', (read) => (file, ...rest) => {
      if (!gone && file === w.fileOf('c1') + '.lock0') { gone = true; fs.unlinkSync(file); }
      return read(file, ...rest);
    }, () => assert.deepStrictEqual(b.take(c1), OURS)));
    assert.deepStrictEqual([...new Set(locks)], ['.lock0']);
  },

  'no lock or half-made file is left by a change that fails'() {
    const w = world(), a = w.window(11);
    a.take(c1);
    during('renameSync', () => () => { throw failure('EIO'); }, () => assert.deepStrictEqual(a.refresh(), []));
    assert.deepStrictEqual(filesIn(w), filesOf('c1'));
  },

  'a claim taken just before this window has its lock to give it back'() {
    const w = world(), a = w.window(11), b = w.window(22);
    a.take(c1);
    w.apart.add(11);
    w.time += 11 * 60000;
    let taken = false;
    during('openSync', (real) => (file, ...rest) => {
      if (!taken && file === w.fileOf('c1') + '.lock0') { taken = true; b.take(c1); }
      return real(file, ...rest);
    }, () => a.drop('tab-1'));
    assert.strictEqual(w.read('c1').pid, 22);
  },

  'one window has it'() {
    const w = world(), a = w.window(11, { how: 'browser' }), b = w.window(22);
    assert.strictEqual(a.holder('claude', 'c1'), null);
    assert.deepStrictEqual(a.take(c1), OURS);
    assert.deepStrictEqual(w.read('c1'), { pid: 11, start: 'its 11', window: 'works', how: 'browser', session: 'c1', kind: 'claude', sid: 'tab-1', at: w.time });
    assert.deepStrictEqual(b.take({ kind: 'claude', id: 'c1', sid: 'tab-9' }), { ours: false, by: by(11, 'browser') });
    assert.deepStrictEqual(b.holder('claude', 'c1'), by(11, 'browser'));
    assert.strictEqual(a.holder('claude', 'c1'), null, 'its own is no other window\'s');
    assert.deepStrictEqual(a.take(c1), HAD);
    assert.deepStrictEqual(b.take({ kind: 'codex', id: 'c1', sid: 'tab-9' }), OURS, 'another conversation');
    assert.deepStrictEqual(fs.readdirSync(w.dir).sort(), [nameOf('claude', 'c1'), nameOf('codex', 'c1')].sort(), 'no lock is left');
  },

  'a tab that closes'() {
    const w = world(), a = w.window(11), b = w.window(22);
    for (const [id, sid] of [['c1', 'tab-1'], ['c2', 'tab-1'], ['d1', 'tab-2'], ['d2', 'tab-2']]) a.take({ kind: 'claude', id, sid });
    b.take({ kind: 'claude', id: 'b1', sid: 'tab-1' });
    const left = () => ['c1', 'c2', 'd1', 'd2', 'b1', 'e1'].filter((id) => fs.existsSync(w.fileOf(id)));
    a.drop('tab-1');
    assert.deepStrictEqual(left(), ['d1', 'd2', 'b1']);
    assert.deepStrictEqual(b.take({ kind: 'claude', id: 'c1', sid: 't' }), OURS);
    a.take({ kind: 'claude', id: 'e1', sid: 'tab-3' });   // so that claims of two tabs are left
    a.dropAll();
    assert.deepStrictEqual(left(), ['c1', 'b1'], 'c1 is the other window\'s now');
    assert.deepStrictEqual(a.refresh(), [], 'and nothing is written again');
    assert.deepStrictEqual(left(), ['c1', 'b1']);
  },

  'a window gone'() {
    const w = world(), a = w.window(11), b = w.window(22);
    a.take(c1);
    w.gone.add(11);
    assert.strictEqual(b.holder('claude', 'c1'), null);
    assert.deepStrictEqual(b.take(c1), OURS);
    assert.strictEqual(w.read('c1').pid, 22);
  },

  'a number used again'() {
    const w = world(), a = w.window(11), b = w.window(22), start = w.time;
    a.take(c1);
    w.apart.add(11);
    w.time = start + 9 * 60000;
    assert.deepStrictEqual(b.holder('claude', 'c1'), by(11));
    w.time = start + UNJOINED_MS;
    assert.deepStrictEqual(b.take(c1), { ours: false, by: by(11) }, 'not over 10 minutes yet');
    w.time = start + 11 * 60000;
    assert.strictEqual(b.holder('claude', 'c1'), null);
    w.apart.delete(11);
    assert.deepStrictEqual(b.holder('claude', 'c1'), by(11), 'joined: it is the window');
    assert.deepStrictEqual(a.refresh(), []);
    assert.strictEqual(w.read('c1').at, w.time);
    w.apart.add(11);
    assert.deepStrictEqual(b.holder('claude', 'c1'), by(11));
    w.time += 11 * 60000;
    assert.deepStrictEqual(b.take(c1), OURS);
    assert.strictEqual(w.read('c1').pid, 22);
  },

  'a number that is another process\'s by now, and when each began is known'() {
    // a second after it was written, whether this window is joined to the one that has the number now or not
    for (const apart of [[], [11]]) {
      const w = world(), b = w.window(22);
      w.window(11).take(c1);
      w.apart = new Set(apart);
      w.time += 1000;
      assert.deepStrictEqual(b.take(c1), { ours: false, by: by(11) }, 'the same process');
      w.began[11] = 'later';
      assert.strictEqual(b.holder('claude', 'c1'), null);
      assert.deepStrictEqual(b.take(c1), OURS);
      assert.strictEqual(w.read('c1').pid, 22);
    }
  },

  'a number whose process can\'t be told from the one before'() {
    // the system doesn't say it now, or didn't then: the number and the ten minutes count, as ever
    for (const [then, since] of [['', 'later'], ['its 11', ''], ['', '']]) {
      const w = world(), b = w.window(22);
      w.began[11] = then;
      w.window(11).take(c1);
      w.began[11] = since;
      assert.deepStrictEqual(b.take(c1), { ours: false, by: by(11) }, `${then}, ${since}`);
      w.apart.add(11);
      w.time += UNJOINED_MS + 1;
      assert.deepStrictEqual(b.take(c1), OURS, `${then}, ${since}`);
    }
  },

  'when a process began'() {
    if (!fs.existsSync('/proc/self/stat')) return;   // where the system doesn't say it there
    const own = startOf(process.pid), kid = fork(__filename, ['child']);
    try {
      assert.match(own, /^\d+$/);
      assert.ok(Number(startOf(kid.pid)) > Number(own), 'one that it has started began later');
      // a program's name stands before it there, whatever it holds
      const name = fs.readFileSync('/proc/self/comm', 'utf8');
      fs.writeFileSync('/proc/self/comm', 'a) (b 1 2');
      assert.match(fs.readFileSync('/proc/self/stat', 'utf8'), /^\d+ \(a\) \(b 1 2\) /);
      assert.strictEqual(startOf(process.pid), own);
      fs.writeFileSync('/proc/self/comm', name);
      assert.strictEqual(startOf(DEAD), '');
    } finally { kid.kill(); }
  },

  'taken while away'() {
    const w = world(), a = w.window(11), b = w.window(22);
    a.take(c1);
    a.take({ kind: 'codex', id: 'kept', sid: 'tab-1' });
    a.take(c2);
    w.apart.add(11);
    w.time += 11 * 60000;
    assert.deepStrictEqual(b.take({ kind: 'claude', id: 'c1', sid: 'tab-9' }), OURS);
    b.take(c2);
    const theirs = fs.readFileSync(w.fileOf('c1'), 'utf8');
    assert.deepStrictEqual(a.refresh(), [c1, c2]);
    assert.strictEqual(fs.readFileSync(w.fileOf('c1'), 'utf8'), theirs);
    assert.deepStrictEqual(a.refresh(), [], 'told once');
    a.drop('tab-1');
    assert.strictEqual(fs.readFileSync(w.fileOf('c1'), 'utf8'), theirs);
  },

  'a drop of a claim taken since'() {
    const w = world(), a = w.window(11), b = w.window(22);
    a.take(c1);
    w.apart.add(11);
    w.time += 11 * 60000;
    b.take(c1);
    a.drop('tab-1');   // before any refresh has told it
    assert.strictEqual(w.read('c1').pid, 22);
  },

  'its own claim, however old'() {
    const w = world(), a = w.window(11);
    a.take(c1);
    w.apart.add(11);
    w.time += 11 * 60000;
    a.drop('tab-1');
    assert.ok(!fs.existsSync(w.fileOf('c1')));
  },

  'half written'() {
    const w = world(), b = w.window(22);
    fs.mkdirSync(w.dir);
    const written = (text) => { fs.writeFileSync(w.fileOf('c1'), text); fs.utimesSync(w.fileOf('c1'), w.time / 1000, w.time / 1000); };
    const good = { pid: 11, window: 'works', how: 'desktop', sid: 'tab-1', at: w.time };
    const texts = ['', '{"pid":', 'null', '7', '[]', ...[{ pid: '11' }, { pid: 0 }, { pid: -1 }, { pid: 1.5 }, { pid: 2 ** 31 }, { at: 'now' }, { at: undefined }]
      .map((wrong) => JSON.stringify({ ...good, ...wrong }))];
    const start = w.time;
    for (const text of texts) {
      w.time = start;
      written(text);
      assert.deepStrictEqual(b.holder('claude', 'c1'), NOBODY, text);
      w.time = start + WRITING_MS - 100;
      assert.deepStrictEqual(b.take(c1), { ours: false, by: NOBODY }, text);
      w.time = start + WRITING_MS + 100;
      assert.strictEqual(b.holder('claude', 'c1'), null, text);
      assert.deepStrictEqual(b.take(c1), OURS, text);
      assert.strictEqual(w.read('c1').pid, 22);
      b.drop('tab-1');
    }
    // one dated well ahead of the clock is not being written
    w.time = start;
    written('');
    w.time = start - 60000;
    assert.strictEqual(b.holder('claude', 'c1'), null);
    w.time = start;
    // fields of another kind in a claim that is otherwise whole
    written(JSON.stringify({ ...good, start: 7, window: {}, how: 5, sid: ['x'] }));
    assert.deepStrictEqual(b.holder('claude', 'c1'), { ...NOBODY, pid: 11 });
  },

  'two that find the same claim of a window gone'() {
    // the other window acts while this one is judging the old claim: the first time it looks, and again under the lock
    for (const [when, first] of [[1, false], [2, true]]) {
      const w = world(), old = w.window(11);
      old.take(c1);
      w.gone.add(11);
      const b = w.window(33);
      let looks = 0, theirs = null;
      const a = w.window(22, { alive: (p) => { if (p === 11 && ++looks === when) theirs = b.take(c1); return !w.gone.has(p); } });
      const mine = a.take(c1);
      assert.strictEqual(mine.ours, first, 'look ' + when);
      assert.strictEqual(theirs.ours, !first, 'look ' + when);
      assert.strictEqual(w.read('c1').pid, first ? 22 : 33);
    }
  },

  'a claim made between this window\'s two looks'() {
    // the old claim is given back and another window takes it anew, after this one saw it and before its lock
    const w = world(), old = w.window(11), b = w.window(33);
    old.take(c1);
    w.gone.add(11);
    let done = false;
    const a = w.window(22, { alive: (p) => { if (p === 11 && !done) { done = true; fs.unlinkSync(w.fileOf('c1')); b.take(c1); } return !w.gone.has(p); } });
    assert.deepStrictEqual(a.take(c1), { ours: false, by: by(33) });
    assert.strictEqual(w.read('c1').pid, 33);
  },

  'a claim given back and made anew under this window\'s lock'() {
    // the old claim goes after this window saw it, and another window makes its own, needing no lock, just as this one
    // is about to write
    const w = world(), old = w.window(11), b = w.window(33);
    old.take(c1);
    w.gone.add(11);
    const a = w.window(22, { alive: (p) => { if (p === 11) fs.rmSync(w.fileOf('c1'), { force: true }); return !w.gone.has(p); } });
    let theirs = null;
    during('openSync', (real) => (file, ...rest) => {
      if (!theirs && file === w.fileOf('c1') && fs.existsSync(file + '.lock0')) { theirs = {}; theirs = b.take(c1); }
      return real(file, ...rest);
    }, () => assert.deepStrictEqual(a.take(c1), { ours: false, by: by(33) }));
    assert.deepStrictEqual(theirs, OURS);
    assert.strictEqual(w.read('c1').pid, 33);
    // and with no other window there to make one, it is this window's, and new to it
    const d1 = { kind: 'claude', id: 'd1', sid: 'tab-1' };
    old.take(d1);
    const c = w.window(44, { alive: (p) => { if (p === 11) fs.rmSync(w.fileOf('d1'), { force: true }); return !w.gone.has(p); } });
    assert.deepStrictEqual(c.take(d1), OURS);
  },

  'a claim\'s lock'() {
    const w = world(), a = w.window(11), b = w.window(22);
    a.take(c1);
    const lock = (n, pid, at = w.time) => fs.writeFileSync(w.fileOf('c1') + '.lock' + n, JSON.stringify({ pid, window: 'works', how: 'desktop', at }));
    // held by a window that is there: nothing is changed
    lock(0, 33);
    const before = fs.readFileSync(w.fileOf('c1'), 'utf8');
    assert.deepStrictEqual(b.take(c1), { ours: false, by: by(11) }, 'a claim that counts is read without its lock');
    fs.writeFileSync(w.fileOf('c2') + '.lock0', JSON.stringify({ pid: 33, at: w.time }));
    assert.deepStrictEqual(b.take({ kind: 'claude', id: 'c2', sid: 'tab-2' }), OURS, 'and one nobody has is made without it');
    b.drop('tab-2');
    fs.unlinkSync(w.fileOf('c2') + '.lock0');
    fs.unlinkSync(w.fileOf('c2'));   // the drop left it: its lock was held
    w.time += 1000;
    a.drop('tab-1');
    assert.strictEqual(fs.readFileSync(w.fileOf('c1'), 'utf8'), before);
    w.gone.add(11);
    assert.deepStrictEqual(b.take(c1), { ours: false, by: NOBODY });
    assert.strictEqual(w.read('c1').pid, 11);
    // left by a window that went while it had it: passed by, and left where it is
    w.gone.add(33);
    assert.deepStrictEqual(b.take(c1), OURS);
    assert.deepStrictEqual(fs.readdirSync(w.dir).sort(), [nameOf('claude', 'c1'), nameOf('claude', 'c1') + '.lock0']);
    // two of them, the second by its age, whoever has that number now
    lock(1, 44, w.time - UNJOINED_MS - 1);
    b.drop('tab-1');
    assert.ok(!fs.existsSync(w.fileOf('c1')));
  },

  'a lock left by a process whose number is another\'s by now'() {
    const w = world(), a = w.window(11), b = w.window(22);
    a.take(c1);
    during('unlinkSync', () => () => { throw failure('EIO'); }, () => a.refresh());   // it goes while it has the lock
    assert.deepStrictEqual(filesIn(w), [nameOf('claude', 'c1'), `${nameOf('claude', 'c1')}.lock0`]);
    w.began[11] = 'later';
    assert.deepStrictEqual(b.take(c1), OURS, 'passed by at once');
    assert.strictEqual(w.read('c1').pid, 22);
  },

  'a folder that can\'t be written'() {
    const w = world(), file = path.join(temp(), 'a-file');
    fs.writeFileSync(file, '');
    const a = w.window(11, { folder: path.join(file, 'claims') });
    assert.deepStrictEqual(a.take(c1), OURS);
    assert.deepStrictEqual(a.take({ kind: 'claude', id: 'c2', sid: 'tab-2' }), OURS);
    assert.strictEqual(a.holder('claude', 'c1'), null);
    assert.deepStrictEqual(a.refresh(), []);
    a.drop('tab-1'); a.dropAll();
    assert.strictEqual(w.logged.length, 1);
    assert.match(w.logged[0], /ENOTDIR/);
  },

  'a folder that takes no new file'() {
    if (process.getuid && process.getuid() === 0) return;   // root writes there all the same
    const w = world(), a = w.window(11);
    fs.mkdirSync(w.dir);
    fs.chmodSync(w.dir, 0o500);
    try {
      assert.deepStrictEqual(a.take(c1), OURS);
      assert.strictEqual(w.logged.length, 1);
      assert.match(w.logged[0], /EACCES/);
    } finally { fs.chmodSync(w.dir, 0o700); }
  },

  async 'two windows at once'() {
    const kids = [fork(__filename, ['child']), fork(__filename, ['child'])];
    const answer = (kid) => new Promise((resolve, reject) => {
      const early = (code) => reject(new Error('a window ended with ' + code));
      kid.once('exit', early);
      kid.once('message', (m) => { kid.off('exit', early); resolve(m); });
    });
    try {
      await Promise.all(kids.map(answer));
      for (let round = 0; round < 5; round++) {
        const w = world(), old = w.window(DEAD);
        // half of the ids have the claim of a window that has gone, half have none
        const stale = IDS.filter((_, i) => i % 2 === round % 2 || i < 40);
        for (const id of stale) old.take({ kind: 'claude', id, sid: 's' });
        const heard = Promise.all(kids.map(answer));
        const at = Date.now() + 20;
        for (const kid of kids) kid.send({ dir: w.dir, at });
        const [one, two] = (await heard).map((m) => new Set(m.ours));
        const wrong = IDS.filter((id) => one.has(id) === two.has(id)).map((id) => `${id}: ${one.has(id) ? 'both' : 'neither'}`);
        assert.deepStrictEqual(wrong, [], 'round ' + round);
        for (const id of IDS) assert.strictEqual(w.read(id).pid, kids[one.has(id) ? 0 : 1].pid, id);
        assert.strictEqual(w.read('c0').start, startOf(w.read('c0').pid), 'and says when it began');
      }
    } finally { for (const kid of kids) kid.kill(); }
  },
};

if (process.argv[2] === 'child') { process.exitCode = 0; child(); } else {
  (async () => {
    for (const [name, run] of Object.entries(tests)) {
      try { await run(); } catch (e) { console.error('FAILED: ' + name); throw e; }
    }
    process.exitCode = 0;
    console.log('CHATCLAIMS OK');
  })().catch((e) => { console.error(e); });
}
