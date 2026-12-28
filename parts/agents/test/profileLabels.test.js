'use strict';
// The labels file (note 232, "What is kept, and where"): the accounts' labels, and which have Due date on, beside the
// list.
const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const L = require('../src/profileLabels');

(async () => {
  assert.strictEqual(L.LABELS_FILE, '~/.config/agentic-works/profile-labels.json');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'perch-labels-')), file = path.join(dir, 'agentic-works', 'profile-labels.json');
  const onDisk = () => JSON.parse(fs.readFileSync(file, 'utf8'));
  assert.deepStrictEqual(L.readLabelsFile(file), { labels: {}, due: {}, ok: true }, 'none yet');
  L.setLabels(file, { a: '' }); L.setDue(file, 'a', false); L.renameLabel(file, 'personal', 'Home'); L.removeLabel(file, 'personal'); L.clearDue(file, 'personal');
  assert.strictEqual(fs.existsSync(file), false, 'nothing changes: nothing written');
  L.setLabels(file, { a: 'personal', b: 'Personal', c: 'work' }); L.setDue(file, 'a', true); L.setDue(file, 'c', true);
  assert.deepStrictEqual(L.readLabelsFile(file), { labels: { a: 'personal', b: 'Personal', c: 'work' }, due: { a: true, c: true }, ok: true });
  assert.strictEqual(fs.statSync(file).mode & 0o777, 0o600);
  // a rename leaves each account's Due date as it is
  L.renameLabel(file, 'personal', 'Home'); assert.deepStrictEqual(L.readLabelsFile(file), { labels: { a: 'Home', b: 'Home', c: 'work' }, due: { a: true, c: true }, ok: true });
  L.setDue(file, 'b', true); L.setDue(file, 'a', false);
  assert.deepStrictEqual(onDisk(), { version: 1, labels: { a: 'Home', b: 'Home', c: 'work' }, due: { c: true, b: true } });
  // a label taken off takes it along, one account's or a group's, and no other's
  L.setDue(file, 'a', true); L.setLabels(file, { a: '' }); assert.deepStrictEqual(onDisk(), { version: 1, labels: { b: 'Home', c: 'work' }, due: { c: true, b: true } });
  L.removeLabel(file, 'home');
  assert.deepStrictEqual(onDisk(), { version: 1, labels: { c: 'work' }, due: { c: true } });
  // and so does another group's label; the same group's, written otherwise, does not
  L.setLabels(file, { c: ' WORK ' }); assert.deepStrictEqual(onDisk(), { version: 1, labels: { c: 'WORK' }, due: { c: true } });
  L.setLabels(file, { c: 'home' }); assert.deepStrictEqual(onDisk(), { version: 1, labels: { c: 'home' }, due: {} });
  // a group made anew starts with none on: only its own accounts'
  L.setLabels(file, { a: 'home', b: 'work' }); for (const id of 'abc') L.setDue(file, id, true);
  L.clearDue(file, ' HOME'); assert.deepStrictEqual(onDisk().due, { b: true });
  // … or with those it is told, of the accounts given: on for them, off for the others given, whatever they had
  L.setDue(file, 'a', true); L.setLabels(file, { a: 'home', c: 'Home' }, ['c', 'z']); assert.deepStrictEqual(onDisk(), { version: 1, labels: { a: 'home', b: 'work', c: 'Home' }, due: { b: true, c: true } });
  L.setLabels(file, { a: 'x', b: 'x' }, ['a']); assert.deepStrictEqual(onDisk(), { version: 1, labels: { a: 'x', b: 'x', c: 'Home' }, due: { a: true, c: true } });
  L.setLabels(file, { a: 'home', b: 'work' }, []); assert.deepStrictEqual(onDisk().due, { c: true });

  // what is written is clean; a group's key finds it in any case
  L.removeLabel(file, 'Work'); L.setLabels(file, { a: '  My \n own ', b: 'my own', c: 'work' }); L.setDue(file, 'b', true);
  assert.deepStrictEqual(onDisk(), { version: 1, labels: { a: 'My own', c: 'work', b: 'my own' }, due: { b: true } });
  // a write that changes nothing leaves the file as it is, however it is laid out
  const text0 = JSON.stringify(onDisk());
  fs.writeFileSync(file, text0);
  L.setLabels(file, { a: 'My own', z: '' }); L.setDue(file, 'b', true); L.setDue(file, 'a', false); L.renameLabel(file, 'gone', 'work'); L.renameLabel(file, 'gone', 'My Own'); L.removeLabel(file, 'gone'); L.clearDue(file, 'gone'); L.clearDue(file, 'work'); L.renameLabel(file, 'work', '  ');
  assert.strictEqual(fs.readFileSync(file, 'utf8'), text0);
  L.renameLabel(file, 'my own', 'MY OWN'); assert.deepStrictEqual(onDisk(), { version: 1, labels: { a: 'MY OWN', c: 'work', b: 'MY OWN' }, due: { b: true } }, 'only the case changed');
  // any words are a label, and an id
  L.setLabels(file, JSON.parse('{"__proto__":"__proto__"}')); L.setDue(file, '__proto__', true);
  assert.deepStrictEqual(Object.entries(L.readLabelsFile(file).due), [['b', true], ['__proto__', true]]);

  // a later build's fields are kept, and the choice an earlier one had for a whole group; its later version, and a file
  // that can't be read, are not written over
  const more = { choices: { x: 'week' }, more: 1 };
  fs.writeFileSync(file, JSON.stringify({ version: 1, labels: { a: 'x', z: 7 }, due: { a: 'later', y: 1 }, ...more }));
  assert.deepStrictEqual(L.readLabelsFile(file), { labels: { a: 'x' }, due: {}, ok: true });
  L.setLabels(file, { b: 'x' }); assert.deepStrictEqual(onDisk(), { version: 1, labels: { a: 'x', z: 7, b: 'x' }, due: { a: 'later', y: 1 }, ...more });
  // no key names the labels that aren't text
  L.renameLabel(file, '', 'Home'); L.removeLabel(file, ''); L.clearDue(file, ''); assert.deepStrictEqual([onDisk().labels, onDisk().due], [{ a: 'x', z: 7, b: 'x' }, { a: 'later', y: 1 }]);
  L.setDue(file, 'z', true); L.removeLabel(file, ''); L.clearDue(file, ''); assert.strictEqual(onDisk().due.z, true, 'nor their Due dates');
  for (const text of ['', '{', '[]', '{"version":2,"labels":{}}', '{"version":1,"labels":["x"]}', '{"version":1,"due":"a"}', '{"version":1,"due":["a"]}']) {
    fs.writeFileSync(file, text);
    assert.strictEqual(L.readLabelsFile(file).ok, false, text); assert.throws(() => L.setLabels(file, { a: 'y' })); assert.strictEqual(fs.readFileSync(file, 'utf8'), text);
    assert.deepStrictEqual(L.readLabelsFile(file), { labels: {}, due: {}, ok: false }, text);
    for (const write of [() => L.setDue(file, 'x', true), () => L.renameLabel(file, 'x', 'y'), () => L.removeLabel(file, 'x'), () => L.clearDue(file, 'x')]) assert.throws(write, /can't be read/);
    assert.strictEqual(fs.readFileSync(file, 'utf8'), text);
  }

  // watched: another window's write is told
  let told = 0;
  const w = L.watchLabels(file, () => { told++; });
  fs.writeFileSync(file, '{}');
  for (let i = 0; i < 500 && !told; i++) await new Promise((r) => setTimeout(r, 10));
  w.close();
  assert(told > 0, 'a write told');
  fs.rmSync(dir, { recursive: true, force: true });
  console.log('PROFILE LABELS OK');
})().catch((e) => { console.error(e); process.exit(1); });
