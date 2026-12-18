'use strict';
// The carry-over (src/carryOver.js, docs/notes/131-folders-under-one-name.md): at each start, once, the few things the
// new version can't fetch again are copied from the old places to the new, file by file and only where the new place
// has none; what is done goes on a record; the old places are never written.
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { ITEMS, readRecord, carryOver } = require('../src/carryOver');
const { oldPlaces, newPlaces, alive } = require('../src/places');

const temps = [];
process.on('exit', () => temps.forEach((d) => { try { fs.chmodSync(d, 0o700); } catch (e) { /* gone */ } fs.rmSync(d, { recursive: true, force: true }); }));
const tests = [];
const test = (name, fn) => tests.push({ name, fn });

function setup() {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'agentic-works-carry-'));
  temps.push(home);
  const logs = [];
  const old = oldPlaces(home);
  const now = newPlaces(home);
  const put = (file, text) => { fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, text); };
  const run = (extra = {}) => carryOver({ home, log: (l) => logs.push(l), ...extra });
  return { home, logs, old, now, put, run };
}
const read = (f) => fs.readFileSync(f, 'utf8');
const exists = (p) => { try { fs.lstatSync(p); return true; } catch (e) { return false; } };
const mode = (p) => fs.statSync(p).mode & 0o777;
const tree = (dir) => (exists(dir) ? fs.readdirSync(dir, { recursive: true }).sort() : []);

function fillOld(s) {
  s.put(path.join(s.old.jay, 'seen.json'), '{"seen":1}');
  const sc = s.old.secretCheck;
  s.put(path.join(sc, 'check.json'), '{"level":"on"}');
  s.put(path.join(sc, 'folders', 'a.json'), '{"a":1}');
  s.put(path.join(sc, 'read', 's1.txt'), 'r1');
  s.put(path.join(sc, 'asked', 's1.txt'), 'a1');
  s.put(path.join(sc, 'secretHook.js'), '// the program');
  s.put(path.join(s.old.secretWindows, 'handles.key'), 'KEYBYTES');
  s.put(path.join(s.old.notedMerges, 'abc'), 'noted');
}

test('the four things go to their new places', () => {
  const s = setup();
  fillOld(s);
  const before = { jay: tree(s.old.jay), sc: tree(s.old.secretCheck), sw: tree(s.old.secretWindows), nm: tree(s.old.notedMerges) };
  const r = s.run();
  assert.deepStrictEqual(r, { copied: ITEMS, failed: [] });
  const pairs = [
    [path.join(s.old.jay, 'seen.json'), s.now.jiraSeen],
    [path.join(s.old.secretCheck, 'check.json'), path.join(s.now.secretCheck, 'check.json')],
    [path.join(s.old.secretCheck, 'folders', 'a.json'), path.join(s.now.secretCheck, 'folders', 'a.json')],
    [path.join(s.old.secretCheck, 'read', 's1.txt'), path.join(s.now.secretCheck, 'read', 's1.txt')],
    [path.join(s.old.secretCheck, 'asked', 's1.txt'), path.join(s.now.secretCheck, 'asked', 's1.txt')],
    [path.join(s.old.secretWindows, 'handles.key'), path.join(s.now.secretWindows, 'handles.key')],
    [path.join(s.old.notedMerges, 'abc'), path.join(s.now.notedMerges, 'abc')],
  ];
  for (const [from, to] of pairs) {
    assert.strictEqual(read(to), read(from), to);
    assert.strictEqual(mode(to), 0o600, to);
  }
  for (const d of [path.dirname(s.now.jiraSeen), s.now.secretCheck, path.join(s.now.secretCheck, 'folders'), s.now.secretWindows, s.now.notedMerges, s.now.share]) {
    assert.strictEqual(mode(d), 0o700, d);
  }
  assert.ok(!exists(path.join(s.now.secretCheck, 'secretHook.js')), 'the program is not carried');
  assert.deepStrictEqual({ jay: tree(s.old.jay), sc: tree(s.old.secretCheck), sw: tree(s.old.secretWindows), nm: tree(s.old.notedMerges) }, before);
  assert.strictEqual(read(path.join(s.old.secretCheck, 'secretHook.js')), '// the program');
  const rec = JSON.parse(read(s.now.record));
  assert.deepStrictEqual(rec.carried, { 'jira-seen': 'copied', 'secret-check': 'copied', 'handles-key': 'copied', 'noted-merges': 'copied' });
  assert.strictEqual(mode(s.now.record), 0o600);
});

test("a thing the old place doesn't have goes on the record as none", () => {
  const s = setup();
  s.put(path.join(s.old.secretCheck, 'secretHook.js'), '// only the program');
  const r = s.run();
  assert.deepStrictEqual(r, { copied: [], failed: [] });
  assert.deepStrictEqual(readRecord(s.now.record).carried, { 'jira-seen': 'none', 'secret-check': 'none', 'handles-key': 'none', 'noted-merges': 'none' });
  assert.deepStrictEqual(s.logs, []);
});

test('a later start reads the record and does nothing', () => {
  const s = setup();
  fillOld(s);
  s.run();
  s.logs.length = 0;
  fs.unlinkSync(s.now.jiraSeen);
  const logs = [];
  const r = carryOver({ home: s.home, log: (l) => logs.push(l) });
  assert.deepStrictEqual(r, { copied: [], failed: [] });
  assert.deepStrictEqual(logs, []);
  assert.ok(!exists(s.now.jiraSeen), 'not brought back');
});

test('a thing on the record as none is done too: what its old place gets later stays there', () => {
  const s = setup();
  s.put(path.join(s.old.secretCheck, 'secretHook.js'), '// only the program');
  s.run();
  assert.deepStrictEqual(readRecord(s.now.record).carried, { 'jira-seen': 'none', 'secret-check': 'none', 'handles-key': 'none', 'noted-merges': 'none' });
  // an older version that still runs writes its old places afterwards
  fillOld(s);
  assert.deepStrictEqual(s.run(), { copied: [], failed: [] });
  for (const p of [s.now.jiraSeen, path.join(s.now.secretCheck, 'check.json'), path.join(s.now.secretWindows, 'handles.key'), path.join(s.now.notedMerges, 'abc')]) {
    assert.ok(!exists(p), `${p} is not carried`);
  }
  assert.deepStrictEqual(s.logs, []);
});

test('a file already at the new place stays', () => {
  const s = setup();
  fillOld(s);
  s.put(s.now.jiraSeen, 'newer bytes');
  const r = s.run();
  assert.ok(r.copied.includes('jira-seen'));
  assert.strictEqual(read(s.now.jiraSeen), 'newer bytes');
  assert.strictEqual(readRecord(s.now.record).carried['jira-seen'], 'copied');
});

test('two carry-overs at once leave each file once and whole', () => {
  const s = setup();
  fillOld(s);
  const fsw = { ...fs, linkSync: (a, b) => { fs.writeFileSync(b, 'the other window'); return fs.linkSync(a, b); } };
  const r = s.run({ fs: fsw });
  assert.deepStrictEqual(r.failed, []);
  assert.strictEqual(read(s.now.jiraSeen), 'the other window');
  assert.deepStrictEqual(tree(path.dirname(s.now.jiraSeen)), ['seen.json']);
  assert.deepStrictEqual(tree(s.now.notedMerges), ['abc']);
  assert.strictEqual(readRecord(s.now.record).carried['jira-seen'], 'copied');
});

test('a failed copy stays off the record', () => {
  if (process.getuid && process.getuid() === 0) return;   // root reads a mode 000 file
  const s = setup();
  fillOld(s);
  const seen = path.join(s.old.jay, 'seen.json');
  fs.chmodSync(seen, 0o000);
  const r = s.run();
  assert.deepStrictEqual(r.failed, ['jira-seen']);
  assert.ok(!('jira-seen' in readRecord(s.now.record).carried));
  assert.ok(!exists(s.now.jiraSeen));
  fs.chmodSync(seen, 0o600);
  const r2 = s.run();
  assert.deepStrictEqual(r2, { copied: ['jira-seen'], failed: [] });
  assert.strictEqual(read(s.now.jiraSeen), '{"seen":1}');
});

test("a temporary copy of a dead process is removed; a live one's is left", () => {
  const s = setup();
  fillOld(s);
  assert.strictEqual(alive(process.pid), true);
  assert.strictEqual(alive(999999999), false);
  const dir = path.dirname(s.now.jiraSeen);
  const dead = path.join(dir, '.seen.json.carry-999999999-1.tmp');
  const live = path.join(dir, `.seen.json.carry-${process.pid}-1.tmp`);
  s.put(dead, 'x');
  s.put(live, 'y');
  s.run();
  assert.ok(!exists(dead));
  assert.ok(exists(live));
  assert.strictEqual(read(s.now.jiraSeen), '{"seen":1}');
});

// whatever number this process' counter is at, a live process' temp file of that name is not this call's to delete
test("a live process' temporary files of any number are left, and the copy still goes in", () => {
  const s = setup();
  fillOld(s);
  const dir = path.dirname(s.now.jiraSeen);
  const lives = [];
  for (let n = 1; n <= 400; n++) {   // more than the earlier tests can have taken
    const f = path.join(dir, `.seen.json.carry-${process.pid}-${n}.tmp`);
    s.put(f, `live ${n}`);
    lives.push(f);
  }
  const r = s.run();
  assert.deepStrictEqual(r.failed, []);
  assert.ok(lives.every((f) => exists(f) && read(f).startsWith('live ')), 'each live file is as it was');
  assert.strictEqual(read(s.now.jiraSeen), '{"seen":1}');
});

test('the other window removing a dead temporary file first is no failure', () => {
  const s = setup();
  fillOld(s);
  const dir = path.dirname(s.now.jiraSeen);
  const dead = path.join(dir, '.seen.json.carry-999999999-1.tmp');
  s.put(dead, 'x');
  const fsw = { ...fs, readdirSync: (...a) => { const l = fs.readdirSync(...a); try { fs.unlinkSync(dead); } catch (e) { /* gone */ } return l; } };
  const r = s.run({ fs: fsw });
  assert.deepStrictEqual(r, { copied: ITEMS, failed: [] });
  assert.strictEqual(readRecord(s.now.record).carried['jira-seen'], 'copied');
});

test('a failing item is logged with its cause', () => {
  const s = setup();
  fillOld(s);
  const fsw = { ...fs, linkSync: (a, b) => { if (b.endsWith('seen.json')) { const e = new Error('no space left'); e.code = 'ENOSPC'; throw e; } return fs.linkSync(a, b); } };
  const r = s.run({ fs: fsw });
  assert.deepStrictEqual(r.failed, ['jira-seen']);
  assert.ok(s.logs.includes('The carry-over of jira-seen failed: no space left'), s.logs.join('|'));
});

// the merges noted in each Claude config folder, ~/.claude's and each profile's, go to agentic-works/noted-merges/ in it
test("a profile's noted merges are carried into its own folder", () => {
  const s = setup();
  fillOld(s);
  const cfg = path.join(s.home, '.config', 'agentic-works', 'profiles', 'p1', 'claude');
  const from = path.join(cfg, 'perch-noted-merges');
  s.put(path.join(from, 'def'), 'noted in p1');
  s.put(path.join(from, 'sub', 'ghi'), 'noted in p1 too');
  const to = path.join(cfg, 'agentic-works', 'noted-merges');
  assert.deepStrictEqual(s.run(), { copied: ITEMS, failed: [] });
  assert.deepStrictEqual(tree(to), ['def', 'sub', path.join('sub', 'ghi')]);
  assert.strictEqual(read(path.join(to, 'def')), 'noted in p1');
  assert.strictEqual(read(path.join(to, 'sub', 'ghi')), 'noted in p1 too');
  for (const f of [path.join(to, 'def'), path.join(to, 'sub', 'ghi')]) assert.strictEqual(mode(f), 0o600, f);
  for (const d of [path.join(cfg, 'agentic-works'), to, path.join(to, 'sub')]) assert.strictEqual(mode(d), 0o700, d);
  assert.deepStrictEqual(tree(s.now.notedMerges), ['abc'], "~/.claude's has its own only");
  assert.deepStrictEqual(tree(from), ['def', 'sub', path.join('sub', 'ghi')], 'the old folder is left as it was');
  assert.strictEqual(readRecord(s.now.record).carried['noted-merges'], 'copied');
});

test("noted-merges goes on the record once every folder's files are in place", () => {
  const s = setup();
  fillOld(s);
  const cfg = path.join(s.home, '.config', 'agentic-works', 'profiles', 'p1', 'claude');
  s.put(path.join(cfg, 'perch-noted-merges', 'def'), 'noted in p1');
  const to = path.join(cfg, 'agentic-works', 'noted-merges', 'def');
  const fsw = { ...fs, linkSync: (a, b) => { if (b === to) { const e = new Error('no space left'); e.code = 'ENOSPC'; throw e; } return fs.linkSync(a, b); } };
  const r = s.run({ fs: fsw });
  assert.deepStrictEqual(r.failed, ['noted-merges']);
  assert.ok(!('noted-merges' in readRecord(s.now.record).carried), 'off the record');
  assert.deepStrictEqual(tree(s.now.notedMerges), ['abc'], "~/.claude's is in place all the same");
  assert.deepStrictEqual(s.run(), { copied: ['noted-merges'], failed: [] });
  assert.strictEqual(read(to), 'noted in p1');
  assert.strictEqual(readRecord(s.now.record).carried['noted-merges'], 'copied');
});

// Only ENOENT and ENOTDIR mean "not there" (src/olderVersions.js). Any other error can't tell: the thing fails, stays
// off the record, and is tried again at the next start
// an `fs` whose `method` fails on each path given, with that path's code
const failing = (method, codes) => ({ ...fs, [method]: (p, ...a) => {
  if (codes[p]) throw Object.assign(new Error(`${codes[p]}: ${method} '${p}'`), { code: codes[p] });
  return fs[method](p, ...a);
} });

test("a file that can't be checked fails its thing, which stays off the record", () => {
  const s = setup();
  fillOld(s);
  const seen = path.join(s.old.jay, 'seen.json');
  const key = path.join(s.old.secretWindows, 'handles.key');
  const r = s.run({ fs: failing('statSync', { [seen]: 'EIO', [key]: 'EACCES' }) });
  assert.deepStrictEqual(r.failed.sort(), ['handles-key', 'jira-seen']);
  const carried = readRecord(s.now.record).carried;
  assert.ok(!('jira-seen' in carried) && !('handles-key' in carried), "off the record, not 'none'");
  assert.ok(s.logs.includes(`The carry-over of handles-key failed: EACCES: statSync '${key}'`), s.logs.join('|'));
  assert.ok(!exists(s.now.jiraSeen) && !exists(path.join(s.now.secretWindows, 'handles.key')));
  assert.deepStrictEqual(s.run(), { copied: ['jira-seen', 'handles-key'], failed: [] }, 'tried again, and carried');
  assert.strictEqual(read(s.now.jiraSeen), '{"seen":1}');
});

test("an old folder that can't be searched fails its thing too", () => {
  if (process.getuid && process.getuid() === 0) return;   // root searches a mode 000 folder
  const s = setup();
  fillOld(s);
  fs.chmodSync(s.old.jay, 0o000);
  try {
    assert.deepStrictEqual(s.run().failed, ['jira-seen']);
    assert.ok(!('jira-seen' in readRecord(s.now.record).carried), "off the record, not 'none'");
  } finally {
    fs.chmodSync(s.old.jay, 0o700);
  }
  assert.deepStrictEqual(s.run(), { copied: ['jira-seen'], failed: [] });
  assert.strictEqual(read(s.now.jiraSeen), '{"seen":1}');
});

test("an old install that can't be checked: no word on the installs that start, so the next start looks again", () => {
  const s = setup();
  fillOld(s);
  s.put(path.join(s.old.codeindex, 'installed.json'), '{}');
  s.put(path.join(s.old.voice, 'installed.json'), '{}');
  const marker = path.join(s.old.voice, 'installed.json');
  const r = s.run({ fs: failing('statSync', { [marker]: 'EACCES' }) });
  assert.deepStrictEqual(r, { copied: ITEMS, failed: ['installs'] });
  const rec = readRecord(s.now.record);
  assert.deepStrictEqual(Object.keys(rec.carried), ITEMS, 'the things are carried and recorded');
  assert.ok(!('installs' in rec), 'the installs are not: the clean-up keeps both old ones');
  assert.ok(s.logs.includes(`The carry-over of installs failed: EACCES: statSync '${marker}'`), s.logs.join('|'));
  assert.deepStrictEqual(s.run(), { copied: [], failed: [] });
  assert.deepStrictEqual(readRecord(s.now.record).installs, {
    codeindex: { models: path.join(s.old.codeindex, 'models') },
    voice: { models: path.join(s.old.voice, 'models') },
  });
});

test("a profiles folder that can't be listed keeps noted-merges off the record", () => {
  const s = setup();
  fillOld(s);
  const profiles = path.join(s.home, '.config', 'agentic-works', 'profiles');
  const cfg = path.join(profiles, 'p1', 'claude');
  s.put(path.join(cfg, 'perch-noted-merges', 'def'), 'noted in p1');
  const r = s.run({ fs: failing('readdirSync', { [profiles]: 'EACCES' }) });
  assert.deepStrictEqual(r.failed, ['noted-merges']);
  assert.ok(!('noted-merges' in readRecord(s.now.record).carried), 'off the record');
  assert.ok(s.logs.includes(`The carry-over of noted-merges failed: ${profiles} can't be listed`), s.logs.join('|'));
  // listed again: the profile's merges are carried, and the thing goes on the record
  assert.deepStrictEqual(s.run(), { copied: ['noted-merges'], failed: [] });
  assert.strictEqual(read(path.join(cfg, 'agentic-works', 'noted-merges', 'def')), 'noted in p1');
  assert.strictEqual(readRecord(s.now.record).carried['noted-merges'], 'copied');
});

test('the record names the old installs', () => {
  const s = setup();
  s.put(path.join(s.old.codeindex, 'installed.json'), '{}');
  s.put(path.join(s.old.voice, 'installed.json'), '{}');
  s.run();
  assert.deepStrictEqual(readRecord(s.now.record).installs, {
    codeindex: { models: path.join(s.home, '.local', 'share', 'perch', 'codeindex', 'models') },
    voice: { models: path.join(s.home, '.local', 'share', 'perch', 'voice', 'models') },
  });
  const t = setup();
  t.run();
  assert.deepStrictEqual(readRecord(t.now.record).installs, {});
});

test('the log says once what came', () => {
  const s = setup();
  fillOld(s);
  s.run();
  assert.deepStrictEqual(s.logs, ['Carried over from the old folders: jira-seen, secret-check, handles-key, noted-merges.']);
});

test('a missing or broken record reads as empty', () => {
  const s = setup();
  assert.deepStrictEqual(readRecord(s.now.record), { version: 1, carried: {} });
  s.put(s.now.record, '{not json');
  assert.deepStrictEqual(readRecord(s.now.record), { version: 1, carried: {} });
});

(() => {
  let failed = 0;
  for (const { name, fn } of tests) {
    try {
      fn();
    } catch (e) {
      failed++;
      console.log(`not ok - ${name}\n${e.stack}`);
    }
  }
  if (failed) { console.log(`${failed} of ${tests.length} failed`); process.exit(1); }
  console.log('carryOver.test.js passed');
})();
