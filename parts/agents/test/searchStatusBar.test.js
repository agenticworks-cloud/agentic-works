// The codebase-search status bar item (src/searchStatusBar.js, docs/notes/206): barState is pure but for `alive`.
const assert = require('assert');
const { barState } = require('../src/searchStatusBar');

const alive = () => true;
assert.deepStrictEqual(barState(null, false, alive).show, false);
assert.deepStrictEqual(barState({ pid: 1, copies: 137, waiting: 0, paused: null }, false, alive).show, false);
assert.deepStrictEqual(barState({ pid: 1, copies: 137, waiting: 134, paused: null, job: { root: '/git/x', phase: 'keywords', done: 3, total: 40 } }, false, alive),
  { show: true, text: '$(sync~spin) Indexing 3/137', tooltip: 'Codebase search: 3 of 137 repositories indexed. Now: x, files 3 of 40. Click to pause.' });
assert.strictEqual(barState({ pid: 1, copies: 10, waiting: 2, paused: null, job: { root: '/git/y', phase: 'vectors', done: 5, total: 9 } }, false, alive).tooltip,
  'Codebase search: 8 of 10 repositories indexed. Now: y, vectors 5 of 9. Click to pause.');
assert.strictEqual(barState({ pid: 1, copies: 10, waiting: 2 }, false, alive).tooltip, 'Codebase search: 8 of 10 repositories indexed. Click to pause.');
assert.deepStrictEqual(barState({ pid: 1, copies: 10, waiting: 2, paused: 'battery' }, true, alive),
  { show: true, text: '$(debug-pause) Indexing paused 8/10', tooltip: 'Codebase search: indexing paused, 8 of 10 repositories indexed. Click to resume.' });
assert.strictEqual(barState({ pid: 1, copies: 10, waiting: 2, paused: null }, true, alive).text, '$(debug-pause) Indexing paused 8/10');
assert.strictEqual(barState({ pid: 1, copies: 10, waiting: 2, paused: 'user' }, false, alive).text, '$(sync~spin) Indexing 8/10', 'only the file is the user\'s pause');
assert.strictEqual(barState({ pid: 1, copies: 10, waiting: 2, paused: 'disk' }, false, alive).tooltip, 'Codebase search: indexing waits: under 2 GiB free. Click to pause it.');
assert.strictEqual(barState({ pid: 1, copies: 10, waiting: 2, paused: 'battery' }, false, alive).tooltip, 'Codebase search: indexing waits: on battery. Click to pause it.');
assert.strictEqual(barState({ pid: 1, copies: 10, waiting: 2, paused: 'switches' }, false, alive).tooltip, 'Codebase search: indexing waits: the search switches cannot be read. Click to pause it.');
assert.strictEqual(barState({ pid: 1, copies: 10, waiting: 2, paused: 'disk' }, false, alive).text, '$(debug-pause) Indexing waits 8/10');
assert.strictEqual(barState({ pid: 1, copies: 10, waiting: 2 }, false, () => false).show, false, 'a service gone leaves its file');
assert.strictEqual(barState({ pid: 1, copies: 10, waiting: 2 }, true, () => false).show, false);
assert.strictEqual(barState({ pid: process.pid, copies: 2, waiting: 1 }, false).show, true, 'the default check finds this process');
assert.strictEqual(barState({ pid: 2 ** 22 + 12345, copies: 2, waiting: 1 }, false).show, false, 'and not one that is not running');
assert.ok(barState({ pid: process.pid, copies: 0, waiting: 1, paused: null, job: null }, false, alive).text.includes('Indexing 0/0'), 'waiting past copies never counts below zero');
console.log('searchStatusBar tests passed');
