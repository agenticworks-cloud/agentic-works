'use strict';
// Selecting rows on the Repos page (note 101, "Several rows…"; its Build rulings)
const assert = require('assert');
const S = require('../media/select.js');
const rows = new Map([['o', 'owner'], ['o/r1', 'repo-local'], ['o/r1/d:a.vsix', 'disk-file'], ['o/r1/d:b.vsix', 'disk-file'],
  ['o/r1/d:c.vsix', 'disk-file'], ['o/r1/d:src', 'disk-dir'], ['o/r1/d:src/d:x', 'disk-file'], ['o/r2', 'repo-multi'],
  ['o/r2/c:1', 'checkout-local'], ['o/r2/c:1/d:f', 'disk-file'], ['o/r2/c:2', 'checkout-local'], ['o/r2/c:2/d:g', 'disk-file'],
  ['w:/ws/d:k', 'ws-file'], ['w:/ws/d:m', 'ws-dir']].map(([id, contextValue]) => [id, { id, contextValue }]));
const parents = new Map([['o', null], ['o/r1', 'o'], ['o/r1/d:a.vsix', 'o/r1'], ['o/r1/d:b.vsix', 'o/r1'], ['o/r1/d:c.vsix', 'o/r1'],
  ['o/r1/d:src', 'o/r1'], ['o/r1/d:src/d:x', 'o/r1/d:src'], ['o/r2', 'o'], ['o/r2/c:1', 'o/r2'], ['o/r2/c:1/d:f', 'o/r2/c:1'],
  ['o/r2/c:2', 'o/r2'], ['o/r2/c:2/d:g', 'o/r2/c:2'], ['w:/ws/d:k', 'w:/ws'], ['w:/ws/d:m', 'w:/ws']]);
const order = [...rows.keys()].filter((id) => !id.startsWith('w:'));
const place = (id) => S.placeOfRow(id, rows, parents);
const ctx = { order, rows, place };
const A = 'o/r1/d:a.vsix', B = 'o/r1/d:b.vsix', C = 'o/r1/d:c.vsix';

assert.deepStrictEqual(['ws-dir', 'ws-file', 'disk-dir', 'disk-file', 'checkout-local', 'checkout-local-foreign', 'newfolder',
  'repo-local', 'repo-multi', 'repo-remote', 'dir', 'file', 'owner'].map((cv) => [S.isLocal({ contextValue: cv }), S.canRename({ contextValue: cv })]),
[[true, true], [true, true], [true, true], [true, true], [true, false], [true, false], [true, false],
  [false, false], [false, false], [false, false], [false, false], [false, false], [false, false]]);
assert.deepStrictEqual(order.map(place), [null, null, 'o/r1', 'o/r1', 'o/r1', 'o/r1', 'o/r1', null, 'self:o/r2/c:1', 'o/r2/c:1', 'self:o/r2/c:2', 'o/r2/c:2']);
assert.strictEqual(place('w:/ws/d:k'), 'w:/ws');
// a click: that row, and it opens; Shift+click: the local rows from the last one clicked, in order, opening nothing
let r = S.clickSelect(S.EMPTY, A, {}, ctx);
assert.deepStrictEqual(r, { sel: { ids: [A], anchor: A }, open: true });
r = S.clickSelect(r.sel, 'o/r1/d:src/d:x', { range: true }, ctx);
assert.deepStrictEqual(r, { sel: { ids: [A, B, C, 'o/r1/d:src', 'o/r1/d:src/d:x'], anchor: A }, open: false });
// Ctrl+click drops one and adds it back in the order shown; the anchor follows
let t = S.clickSelect(r.sel, B, { toggle: true }, ctx);
assert.deepStrictEqual([t.sel.ids, t.sel.anchor, t.open], [[A, C, 'o/r1/d:src', 'o/r1/d:src/d:x'], B, false]);
assert.deepStrictEqual(S.clickSelect(t.sel, B, { toggle: true }, ctx).sel.ids, r.sel.ids);
// Shift or Ctrl in another place, or on a row that isn't local: a plain click
for (const [id, mods] of [['o/r2/c:1/d:f', { range: true }], ['o/r2/c:1/d:f', { toggle: true }], ['o/r2', { range: true }], ['o/r2/c:1', { toggle: true }]])
  assert.deepStrictEqual(S.clickSelect(r.sel, id, mods, ctx), { sel: { ids: [id], anchor: id }, open: true }, id);
assert.deepStrictEqual(S.clickSelect({ ids: ['o/r2/c:1'], anchor: 'o/r2/c:1' }, 'o/r2/c:1/d:f', { range: true }, ctx).sel.ids, ['o/r2/c:1/d:f'], "a copy's row and its file: two places");
assert.deepStrictEqual(S.clickSelect({ ids: [A], anchor: A }, A, { toggle: true }, ctx).sel, { ids: [], anchor: A }, 'the only one: none');
// the keys
const k = (key, mods, sel, focus) => S.treeKey(key, mods, { sel, focus, ...ctx });
const abc = { ids: [A, B, C], anchor: A };
assert.deepStrictEqual(k('Delete', {}, abc, C), { delete: [A, B, C] });
assert.deepStrictEqual(k('Backspace', { meta: true }, abc, C), { delete: [A, B, C] });
assert.strictEqual(k('Backspace', {}, abc, C), null);
assert.strictEqual(k('Delete', {}, { ids: ['o/r1'], anchor: 'o/r1' }, 'o/r1'), null, 'not a local row');
assert.deepStrictEqual(k('Escape', {}, abc, C), { sel: { ids: [C], anchor: C } });
assert.strictEqual(k('Escape', {}, { ids: [C], anchor: C }, C), null);
assert.deepStrictEqual(k('F2', {}, { ids: [C], anchor: C }, C), { rename: C });
assert.strictEqual(k('F2', {}, abc, C), null, 'Review Focus 3: several selected');
// A3 (final review): F2 renames the focused row when no more than one is selected
assert.deepStrictEqual(k('F2', {}, S.EMPTY, B), { rename: B }, 'none selected: the focused row');
assert.strictEqual(k('F2', {}, S.EMPTY, 'o/r2/c:1'), null, 'none selected, the focus on a copy: no');
assert.strictEqual(k('F2', {}, S.EMPTY, 'w:/ws/d:k'), null, "none selected, the focus not in this tree's rows");
assert.deepStrictEqual(k('F2', {}, { ids: [C], anchor: C }, B), { rename: C }, 'one selected, the focus elsewhere: the selected one');
// A4: Shift+arrow from the last row clicked, or from the focus when that row isn't shown
assert.deepStrictEqual(k('ArrowDown', { shift: true }, { ids: [], anchor: 'o/r1/d:gone' }, B), { focus: C, sel: { ids: [B, C], anchor: B } }, 'the anchor is not shown: from the focus');
assert.deepStrictEqual(k('ArrowDown', { shift: true }, { ids: [A], anchor: 'o/r1/d:gone' }, B), { focus: C, sel: { ids: [B, C], anchor: B } });
// B4: Escape with the focus outside the selection leaves the last of it
assert.deepStrictEqual(k('Escape', {}, { ids: [A, C], anchor: A }, B), { sel: { ids: [C], anchor: C } }, 'the focus not in the selection: the last one');
assert.strictEqual(k('F2', {}, { ids: ['o/r2/c:1'], anchor: 'o/r2/c:1' }, 'o/r2/c:1'), null, "a copy's own row");
for (const key of ['Delete', 'F2', 'Escape']) assert.strictEqual(k(key, {}, { ids: ['w:/ws/d:k'], anchor: 'w:/ws/d:k' }, A), null, `Review Focus 3: ${key}`);
assert.deepStrictEqual(k('ArrowDown', { shift: true }, { ids: [A], anchor: A }, A), { focus: B, sel: { ids: [A, B], anchor: A } });
assert.deepStrictEqual(k('ArrowUp', { shift: true }, { ids: [A], anchor: A }, A), { focus: 'o/r1', sel: { ids: ['o/r1'], anchor: 'o/r1' } });
assert.strictEqual(k('ArrowDown', {}, abc, A), null, "a plain arrow is move()'s");
// Review Focus 1: rows that go, or a folder closed, leave the selection
assert.deepStrictEqual(S.inOrder([C, 'zz', A], order), [A, C]);
const sel = { ids: [A, 'o/r1/d:src/d:x', 'w:/ws/d:k'], anchor: A };
assert.deepStrictEqual(S.selAfterRows(sel, 'o/r1', ['o/r1/d:src'], parents), { ids: ['o/r1/d:src/d:x', 'w:/ws/d:k'], anchor: null });
assert.deepStrictEqual(S.selAfterRows(sel, null, [], parents).ids, ['w:/ws/d:k'], 'its owner gone: the rows under it go');
assert.deepStrictEqual(S.selAfterRows(sel, 'w:/ws', [], parents).ids, [A, 'o/r1/d:src/d:x']);
assert.strictEqual(S.selAfterRows(sel, 'o/r1', [A, 'o/r1/d:src'], parents), sel, 'nothing went: the same selection');
assert.deepStrictEqual(S.selAfterCollapse(sel, 'o/r1/d:src', parents), { ids: [A, 'w:/ws/d:k'], anchor: A });
assert.ok(S.isUnder('o/r1/d:src/d:x', 'o/r1', parents) && !S.isUnder('o/r1', 'o/r1', parents));
// Delete…: where the focus goes when rows go
{
  const list = ['o', 'o/r1', A, B, C, 'o/r1/d:src', 'o/r1/d:src/d:x', 'o/r2'];
  assert.strictEqual(S.nextFocus(list, [A, B], parents), C);
  assert.strictEqual(S.nextFocus(list, ['o/r1/d:src'], parents), 'o/r2', 'not a row inside a folder that went');
  assert.strictEqual(S.nextFocus(['o', 'o/r1', A, B], [B], parents), A, 'none after: the one before');
  assert.strictEqual(S.nextFocus(['w:/ws/d:k'], ['w:/ws/d:k'], parents), 'w:/ws', "none left: its parent, a workspace's line");
}
// A1: a workspace's own line going is not a row of either tree
assert.deepStrictEqual([S.onlyLines(['w:/ws'], ['w:/ws', 'w:/o']), S.onlyLines(['w:/ws', 'w:/ws/d:k'], ['w:/ws']), S.onlyLines([], ['w:/ws']), S.onlyLines(['w:/ws/d:k'], ['w:/ws'])], [true, false, false, false]);
// Rename… (note 101)
assert.deepStrictEqual([['agentic-works-1.1.35.vsix', false], ['a.tar.gz', false], ['.gitignore', false], ['README', false], ['src.d', true]]
  .map(([n, d]) => S.renameRange(n, d)), [[0, 20], [0, 5], [0, 10], [0, 6], [0, 5]]);
const okName = (name) => ({ name, ok: true });
assert.deepStrictEqual([
  { name: 'a.txt', typed: 'a.txt', check: null }, { name: 'a.txt', typed: 'b.txt', check: null }, { name: 'a.txt', typed: 'b.txt', check: okName('b.txt') },
  { name: 'a.txt', typed: 'b.txt', check: okName('c.txt') }, { name: 'a.txt', typed: 'b.txt', check: { name: 'b.txt', ok: false } },
  { name: 'a.txt', typed: 'b.txt', check: okName('b.txt'), busy: true }, { name: 'a.txt', typed: 'A.txt', check: okName('A.txt') },
].map(S.renameReady), ['close', null, 'rename', null, null, null, 'rename']);
assert.strictEqual(S.RENAME_HINT, 'Enter renames · Escape cancels');
assert.deepStrictEqual(['o/r1/d:src', 'o/r1/d:src/d:x', 'o/r1/d:srcx', 'o/r2'].map((x) => S.renamedId(x, 'o/r1/d:src', 'o/r1/d:lib')),
  ['o/r1/d:lib', 'o/r1/d:lib/d:x', 'o/r1/d:srcx', 'o/r2']);
console.log('SELECT OK');
