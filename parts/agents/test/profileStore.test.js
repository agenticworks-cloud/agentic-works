'use strict';
// The machine-wide profile store: one file, atomic writes, never overwriting what it can't read.
// a run that stops before it prints 'profileStore tests passed' fails: on a wait that never ends, with nothing left to
// keep it running, node stops, and with 0 unless this says otherwise
process.exitCode = 1;
const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { ProfileStore, readProfilesFile } = require('../src/profileStore');
const { emptyList, addProfile, noteUsed } = require('../src/profiles');

const waitFor = async (cond, ms = 2000) => {
  const end = Date.now() + ms;
  while (!cond() && Date.now() < end) await new Promise((r) => setTimeout(r, 20));
  return cond();
};
const acme = (l) => addProfile(l, { name: 'Acme', vendor: 'claude', way: 'signIn' }).list;

async function main() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'profile-store-'));
  try {
    const f = path.join(dir, 'profiles.json');

    // a missing file reads as an empty list
    assert.deepStrictEqual(readProfilesFile(f), { list: emptyList(), ok: true });
    assert.deepStrictEqual(new ProfileStore({ file: f }).list, emptyList());

    // update writes atomically, mode 600, and a second store reads it
    const a = new ProfileStore({ file: f });
    const written = a.update(acme);
    assert.strictEqual(written.profiles.length, 1);
    assert.strictEqual(fs.statSync(f).mode & 0o777, 0o600);
    assert.deepStrictEqual(fs.readdirSync(dir), ['profiles.json']);
    assert.deepStrictEqual(new ProfileStore({ file: f }).list, written);

    // a corrupt file is never overwritten
    const bad = path.join(dir, 'bad', 'profiles.json');
    fs.mkdirSync(path.dirname(bad));
    fs.writeFileSync(bad, '{"profiles": [');
    const b = new ProfileStore({ file: bad });
    assert.deepStrictEqual(b.list, emptyList());
    assert.strictEqual(readProfilesFile(bad).ok, false);
    assert.throws(() => b.update((l) => l), new RegExp(`profiles\\.json could not be read: ${bad.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}`));
    assert.strictEqual(fs.readFileSync(bad, 'utf8'), '{"profiles": [');

    // a file this build doesn't understand is never overwritten
    for (const [i, text] of ['[]', 'null', '"x"', '{"profiles":"x"}', '{"version":2,"profiles":[]}'].entries()) {
      const odd = path.join(dir, `odd${i}`, 'profiles.json');
      fs.mkdirSync(path.dirname(odd));
      fs.writeFileSync(odd, text);
      assert.strictEqual(readProfilesFile(odd).ok, false, text);
      assert.throws(() => new ProfileStore({ file: odd }).update((l) => l), /profiles\.json could not be read/, text);
      assert.strictEqual(fs.readFileSync(odd, 'utf8'), text, text);
    }

    // an empty file reads as an empty list
    const blank = path.join(dir, 'blank.json');
    for (const text of ['', ' \n']) {
      fs.writeFileSync(blank, text);
      assert.deepStrictEqual(readProfilesFile(blank), { list: emptyList(), ok: true });
    }

    // ok: false while the file could not be read at the start and no good read has come since (R15)
    assert.strictEqual(new ProfileStore({ file: f }).ok, true, 'a file read');
    assert.strictEqual(new ProfileStore({ file: path.join(dir, 'none.json') }).ok, true, 'no file: an empty list, read');
    const okFile = path.join(dir, 'ok', 'profiles.json');
    fs.mkdirSync(path.dirname(okFile));
    fs.writeFileSync(okFile, '{ half');
    const o = new ProfileStore({ file: okFile });
    assert.strictEqual(o.ok, false, 'unreadable at the start');
    assert.throws(() => o.update((l) => l), /could not be read/);
    assert.strictEqual(o.ok, false, 'and still, with no good read since');
    fs.writeFileSync(okFile, '');
    o.update((l) => l);
    assert.strictEqual(o.ok, true, 'a good read');
    fs.writeFileSync(okFile, '{ half');
    assert.throws(() => o.update((l) => l), /could not be read/);
    assert.strictEqual(o.ok, true, 'a bad read after a good one leaves it');

    // a throwing fn writes nothing
    const before = fs.readFileSync(f, 'utf8');
    assert.throws(() => a.update(() => { throw new Error('no'); }), /no/);
    assert.strictEqual(fs.readFileSync(f, 'utf8'), before);

    // a missing folder is made, mode 700
    const deep = path.join(dir, 'new', 'profiles.json');
    new ProfileStore({ file: deep }).update(acme);
    assert.strictEqual(fs.statSync(path.dirname(deep)).mode & 0o777, 0o700);

    // an update that changes nothing writes nothing: the file keeps its text (here not as the store would write it) and
    // stays the same file
    const same = path.join(dir, 'same', 'profiles.json');
    fs.mkdirSync(path.dirname(same));
    const s = new ProfileStore({ file: same });
    const id = s.update(acme).profiles[0].id;
    fs.writeFileSync(same, JSON.stringify(JSON.parse(fs.readFileSync(same, 'utf8'))));
    const text = fs.readFileSync(same, 'utf8'), ino = fs.statSync(same).ino;
    assert.deepStrictEqual(s.update((l) => l), s.list);
    assert.deepStrictEqual([fs.readFileSync(same, 'utf8'), fs.statSync(same).ino], [text, ino], 'not written');
    // judged on the file as read then, not on the list the store holds: one behind the file never stops a write
    s.update((l) => noteUsed(l, id));
    new ProfileStore({ file: same }).update((l) => Object.assign(l, { last: { claude: null, codex: null } }));   // another window's
    assert.strictEqual(s.list.last.claude, id, 'this store is behind the file');
    s.update((l) => noteUsed(l, id));
    assert.strictEqual(JSON.parse(fs.readFileSync(same, 'utf8')).last.claude, id, 'written: the file did not have it');

    // another writer is seen through watch, and the store's own write fires once
    const seen = [];
    const first = new ProfileStore({ file: f, onChange: (l) => seen.push(l) });
    first.watch();
    try {
      const second = new ProfileStore({ file: f });
      const next = second.update((l) => addProfile(l, { name: 'Beta', vendor: 'codex', way: 'chatgpt' }).list);
      assert.ok(await waitFor(() => seen.length > 0), 'onChange fired');
      assert.deepStrictEqual(seen[seen.length - 1], next);
      assert.deepStrictEqual(first.list, next);
      const n = seen.length;
      first.update((l) => addProfile(l, { name: 'Gamma', vendor: 'claude', way: 'gateway' }).list);
      assert.strictEqual(seen.length, n + 1, 'own update calls onChange at once');
      await new Promise((r) => setTimeout(r, 200));
      assert.strictEqual(seen.length, n + 1, 'the watcher does not call it a second time');
    } finally { first.dispose(); first.dispose(); }

    // a good read by the watch makes a store unreadable at the start ok, though its list is the same (an empty one)
    const watched = path.join(dir, 'watched', 'profiles.json');
    fs.mkdirSync(path.dirname(watched));
    fs.writeFileSync(watched, 'nope');
    const ws = new ProfileStore({ file: watched });
    ws.watch();
    try {
      assert.strictEqual(ws.ok, false);
      fs.writeFileSync(watched, ' \n');
      assert.ok(await waitFor(() => ws.ok), 'ok once the watch reads it');
      assert.deepStrictEqual(ws.list, emptyList());
    } finally { ws.dispose(); }

    // the list is flushed to disk before it is put in place (R88): its temp file synced, then renamed over the file
    const flushed = path.join(dir, 'flushed', 'profiles.json');
    const calls = [], SPY = ['fsyncSync', 'renameSync'], real = {};
    for (const k of SPY) { real[k] = fs[k]; fs[k] = function (...args) { calls.push([k, String(args[0])]); return real[k].apply(this, args); }; }
    try { new ProfileStore({ file: flushed }).update(acme); } finally { for (const k of SPY) fs[k] = real[k]; }
    const synced = calls.findIndex(([k]) => k === 'fsyncSync'), renamed = calls.findIndex(([k, a]) => k === 'renameSync' && a.endsWith('.tmp'));
    assert.ok(synced >= 0 && renamed > synced, `synced, then renamed: ${JSON.stringify(calls.map(([k]) => k))}`);
    assert.deepStrictEqual(readProfilesFile(flushed).list.profiles.map((p) => p.name), ['Acme']);
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
  process.exitCode = 0;   // it got here: the 1 set at the top is cleared
  console.log('profileStore tests passed');
}
main().catch((e) => { console.error(e); process.exit(1); });
