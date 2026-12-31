'use strict';
// The file of what is queued in a tab that waits for an account (note 232): whole or not there, its owner's only, and
// gone once nobody comes back for it.
process.exitCode = 1;   // until the last line: a run that stops before it fails
require('../../../test/ownTemp');   // what this file makes in the temp folder goes as it ends
const assert = require('assert');
const fs = require('fs'), os = require('os'), path = require('path');
const { save, load, drop, sweep } = require('../src/waitStore');

const dir = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'perch-waits-')), 'storage', 'waits'), DAY = 86400000;
const composed = (text, more) => ({ text, images: [], chips: [], body: text, tag: '', files: [], front: null, own: false, ...more });
const ITEMS = [
  { qid: 'q1', composed: composed('one'), ids: ['i1', 'i2'], carried: { handoff: true, records: 2, tldr: false, pack: '' }, first: true },
  { qid: 'q2', composed: composed('zwei …\n', { images: [{ mime: 'image/png', data: 'iVBORw0KGgo=', thumb: 'data:,' }], chips: [{ id: 'c1', path: '/tmp/a b.txt', dir: false }], files: ['src/a.js:1-9'], front: '/tmp/b.js', own: true }) },
];
// what the file holds of a wait with these messages, as it is read back
const kept = (messages, more) => ({ since: 1766620440000, over: false, telling: '', conversations: ['c1'], tldr: null, messages, ...more });
const TLDR = { lines: ['Ana asks you to check the rotated keys.'], count: 3, unit: 'message', to: '2026-12-24T09:00:00.000Z', at: '2026-12-24T09:01:00.000Z' };
const names = () => fs.readdirSync(dir), file = (name) => path.join(dir, name);

// saved and read back the same, pictures and files too; a file and a folder of its owner's only, and nothing beside it
assert.strictEqual(load(dir, 'tab-1'), null);
save(dir, 'tab-1', kept(ITEMS));
assert.deepStrictEqual([load(dir, 'tab-1'), names()], [kept(ITEMS), ['tab-1.json']]);
if (process.platform !== 'win32') assert.deepStrictEqual([fs.statSync(file('tab-1.json')).mode & 0o777, fs.statSync(dir).mode & 0o777], [0o600, 0o700]);
// one that is over, with what is still to be asked for, and the TL;DR that goes along
for (const more of [{ over: true }, { over: true, telling: 'i9' }, { tldr: TLDR }]) {
  save(dir, 'tab-1', kept([], more));
  assert.deepStrictEqual(load(dir, 'tab-1'), kept([], more));
}
// what waits in the tab's own box for its page (note 225), alone or beside messages; and what is no such thing, which
// is left without the rest being lost
const BOX = { text: 'two\n\nzwei …', files: ['/tmp/a b.txt'] };
for (const box of [BOX, { ...BOX, files: [] }, { ...BOX, text: '' }]) for (const messages of [[], ITEMS]) {
  save(dir, 'tab-1', kept(messages, { over: true, box }));
  assert.deepStrictEqual(load(dir, 'tab-1'), kept(messages, { over: true, box }));
}
for (const box of [null, 7, 'two', [], {}, { text: 'two' }, { files: [] }, { ...BOX, text: 1 }, { ...BOX, files: 'a' }, { ...BOX, files: [1] }]) {
  save(dir, 'tab-1', kept(ITEMS, { box }));
  assert.deepStrictEqual(load(dir, 'tab-1'), kept(ITEMS), JSON.stringify(box));
}
// what isn't needed may be left out, and a TL;DR that isn't one goes nowhere
save(dir, 'tab-1', { since: 1, messages: [], tldr: { lines: ['</tldr_ahead>'] } });
assert.deepStrictEqual(load(dir, 'tab-1'), { since: 1, over: false, telling: '', conversations: [], tldr: null, messages: [] });
save(dir, 'tab-1', kept(ITEMS));

// one half written is never read: neither what a killed window left beside the file, nor a file that is cut off, or
// has something else. What it left doesn't stop the next write either, under the same process's id
const half = `tab-1.json.${process.pid}.tmp`;
fs.writeFileSync(file(half), '[{"qid":"q9"');
assert.deepStrictEqual(load(dir, 'tab-1'), kept(ITEMS));
save(dir, 'tab-1', kept(ITEMS.slice(1)));
assert.deepStrictEqual([load(dir, 'tab-1'), names()], [kept(ITEMS.slice(1)), ['tab-1.json']]);
const broken = [null, { qid: 'q1' }, { qid: 'q2', composed: { text: 'no body' } }, { ...ITEMS[0], ids: [1] }].map((m) => kept([ITEMS[1], m]));
const others = [[], {}, null, ITEMS, { messages: [] }, { since: 'now', messages: [] }, { since: 1 }, kept([], { conversations: [1] })];
for (const text of ['', '{"since":', ...[...broken, ...others].map((x) => JSON.stringify(x))]) {
  fs.writeFileSync(file('tab-2.json'), text);
  assert.strictEqual(load(dir, 'tab-2'), null, text);
}

// a write that fails leaves the file as it was, and says so
{ const { renameSync } = fs; fs.renameSync = () => { throw new Error('no room'); };
  try { assert.throws(() => save(dir, 'tab-1', kept(ITEMS)), /no room/); } finally { fs.renameSync = renameSync; }
  assert.deepStrictEqual([load(dir, 'tab-1'), names()], [kept(ITEMS.slice(1)), ['tab-1.json', 'tab-2.json']]); }

// an id that is no file name is refused
for (const id of ['', '..', '../tab-1', 'a/b', 'a.b', 'x'.repeat(101), null, 7]) {
  assert.throws(() => save(dir, id, kept(ITEMS)), /can have no file/); assert.strictEqual(load(dir, id), null); drop(dir, id);
}
assert.deepStrictEqual(names(), ['tab-1.json', 'tab-2.json']);

// dropped, with what a cut-off write left, and no other tab's
fs.writeFileSync(file('tab-2.json.1.tmp'), '['); drop(dir, 'tab-2'); drop(dir, 'tab-2'); drop(path.join(dir, 'none'), 'tab-2');
assert.deepStrictEqual(names(), ['tab-1.json']);

// swept: files of no tab here, 90 days after they were last written
const now = Date.UTC(2026, 11, 24), old = { here: 200, 'just-in': 90, over: 91 };
for (const [id, days] of Object.entries(old)) { save(dir, id, kept([])); fs.utimesSync(file(`${id}.json`), (now - days * DAY) / 1000, (now - days * DAY) / 1000); }
fs.writeFileSync(file('over.json.1.tmp'), '['); fs.utimesSync(file('over.json.1.tmp'), (now - 91 * DAY) / 1000, (now - 91 * DAY) / 1000);
drop(dir, 'tab-1'); sweep(dir, ['here'], now); sweep(path.join(dir, 'none'), [], now);
assert.deepStrictEqual(names(), ['here.json', 'just-in.json']);

process.exitCode = 0;
console.log('WAIT STORE OK');
