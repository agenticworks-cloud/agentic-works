'use strict';
// Which rows stand for a path on this machine, and their place (note 101, "Several rows…").
const assert = require('assert');
const { localOf, rowsOf } = require('../src/localRows.js');
const nodes = new Map(Object.entries({
  'w:/ws': { kind: 'wsRoot', path: '/ws' },
  'w:/ws/d:a': { kind: 'disk', path: '/ws/a', dir: true, ws: true },
  'w:/ws/d:a/d:b.txt': { kind: 'disk', path: '/ws/a/b.txt', dir: false, ws: true },
  o: { kind: 'owner' },
  'o/r:acme/one': { kind: 'repo', repo: { fullName: 'acme/one' } },
  'o/r:acme/one/d:x.vsix': { kind: 'disk', path: '/c/one/x.vsix', dir: false },
  'o/r:acme/two': { kind: 'repo', repo: { fullName: 'acme/two' } },
  'o/r:acme/two/c:/c1': { kind: 'checkout', checkout: { path: '/c1' } },
  'o/r:acme/two/c:/c1/d:f': { kind: 'disk', path: '/c1/f', dir: false },
  'o/r:acme/none': { kind: 'repo', repo: { fullName: 'acme/none' } },
  'o/n:/nf': { kind: 'newFolder', rec: { path: '/nf' } },
}));
const parents = new Map(Object.entries({ o: null, 'w:/ws/d:a': 'w:/ws', 'w:/ws/d:a/d:b.txt': 'w:/ws/d:a', 'o/r:acme/one': 'o',
  'o/r:acme/one/d:x.vsix': 'o/r:acme/one', 'o/r:acme/two': 'o', 'o/r:acme/two/c:/c1': 'o/r:acme/two',
  'o/r:acme/two/c:/c1/d:f': 'o/r:acme/two/c:/c1', 'o/r:acme/none': 'o', 'o/n:/nf': 'o' }));
const store = { node: (id) => nodes.get(id), parentOf: (id) => parents.get(id) };
const copies = { 'acme/one': [{ path: '/c/one' }], 'acme/two': [{ path: '/c1' }, { path: '/c2' }], 'acme/none': [] };
const co = (repo) => copies[repo.fullName];

assert.deepStrictEqual(localOf(store, 'w:/ws/d:a/d:b.txt', co), { id: 'w:/ws/d:a/d:b.txt', path: '/ws/a/b.txt', place: 'w:/ws' });
assert.strictEqual(localOf(store, 'o/r:acme/one/d:x.vsix', co).place, 'o/r:acme/one', 'under a repo with one copy');
assert.strictEqual(localOf(store, 'o/r:acme/two/c:/c1/d:f', co).place, 'o/r:acme/two/c:/c1', 'under one copy of several');
assert.deepStrictEqual(['o/r:acme/two/c:/c1', 'o/n:/nf', 'o/r:acme/one'].map((id) => localOf(store, id, co)), [
  { id: 'o/r:acme/two/c:/c1', path: '/c1', place: 'self:o/r:acme/two/c:/c1' },
  { id: 'o/n:/nf', path: '/nf', place: 'self:o/n:/nf' },
  { id: 'o/r:acme/one', path: '/c/one', place: 'self:o/r:acme/one', stays: true }], "a repo's row stays when its only copy goes: it is drawn again as only on GitHub");
assert.deepStrictEqual(rowsOf(store, ['o/r:acme/one'], co).items.map((r) => !!r.stays), [true]);
assert.ok(!localOf(store, 'o/r:acme/two/c:/c1', co).stays && !localOf(store, 'o/n:/nf', co).stays);
for (const id of ['o', 'o/r:acme/two', 'o/r:acme/none', 'nope']) assert.strictEqual(localOf(store, id, co), null, id);
assert.deepStrictEqual(rowsOf(store, ['w:/ws/d:a', 'w:/ws/d:a/d:b.txt'], co).items.map((r) => r.path), ['/ws/a', '/ws/a/b.txt']);
assert.deepStrictEqual(rowsOf(store, ['o/r:acme/two/c:/c1', 'o/r:acme/two/c:/c1/d:f'], co), { refused: 'the rows are in more than one place' }, "a copy's own row is a place by itself");
assert.deepStrictEqual(rowsOf(store, ['w:/ws/d:a', 'o/r:acme/one/d:x.vsix'], co), { refused: 'the rows are in more than one place' });
assert.deepStrictEqual(rowsOf(store, ['w:/ws/d:a', 'o'], co), { refused: 'one of them is not on this machine' });
for (const ids of [[], 'w:/ws/d:a', [3], ['w:/ws/d:a', 'nope']]) assert.strictEqual(rowsOf(store, ids, co), null, JSON.stringify(ids));
console.log('LOCAL ROWS OK');
