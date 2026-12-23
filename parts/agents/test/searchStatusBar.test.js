// The codebase-search status bar item (src/searchStatusBar.js, docs/notes/241): barState is pure but for `alive`.
const assert = require('assert');
const { barState, indexing, SearchStatusBar } = require('../src/searchStatusBar');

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
assert.strictEqual(barState({ pid: 1, waiting: 2 }, false, alive).show, false, 'no count of the copies: nothing to say');

// the state the item and the index panel show (its line and the footer's pill): null while nothing waits
assert.strictEqual(indexing(null, false, alive), null);
assert.strictEqual(indexing({ pid: 1, copies: 137, waiting: 0, paused: null }, true, alive), null, 'nothing waits: none, even paused');
assert.strictEqual(indexing({ pid: 1, copies: 10, waiting: 2 }, false, () => false), null, 'no service');
assert.strictEqual(indexing({ pid: 1, copies: '10', waiting: 2 }, false, alive), null);
assert.deepStrictEqual(indexing({ pid: 1, copies: 137, waiting: 134, paused: null, job: { root: '/git/x', phase: 'keywords', done: 3, total: 40, urgent: false } }, false, alive),
  { state: 'indexing', ready: 3, copies: 137, why: null, job: { name: 'x', phase: 'files', done: 3, total: 40 } });
assert.deepStrictEqual(indexing({ pid: 1, copies: 10, waiting: 2, job: { root: '/git/y', phase: 'meaning', done: 5, total: 9 } }, false, alive).job, { name: 'y', phase: 'vectors', done: 5, total: 9 });
assert.deepStrictEqual(indexing({ pid: 1, copies: 10, waiting: 2, paused: null, job: null }, false, alive), { state: 'indexing', ready: 8, copies: 10, why: null, job: null });
assert.deepStrictEqual(indexing({ pid: 1, copies: 10, waiting: 2, paused: 'battery', job: { root: '/git/y', phase: 'meaning', done: 5, total: 9 } }, true, alive),
  { state: 'paused', ready: 8, copies: 10, why: null, job: null }, 'the user\'s pause: no job named, whatever else holds');
assert.deepStrictEqual(indexing({ pid: 1, copies: 10, waiting: 2, paused: 'disk', job: { root: '/git/y', phase: 'meaning', done: 5, total: 9 } }, false, alive),
  { state: 'waits', ready: 8, copies: 10, why: 'under 2 GiB free', job: null });
assert.strictEqual(indexing({ pid: 1, copies: 10, waiting: 2, paused: 'user' }, false, alive).state, 'indexing', 'only the file is the user\'s pause');

// the item tells its owner the state as it changes (the panel's line and the pill), and none once stopped
{
  let progress = { pid: process.pid, copies: 10, waiting: 2, paused: null, job: null }, userPaused = false;
  const items = [], told = [];
  const vscode = { StatusBarAlignment: { Right: 2 }, window: { createStatusBarItem: (id) => { const it = { id, shown: false, show() { this.shown = true; }, hide() { this.shown = false; }, dispose() {} }; items.push(it); return it; } } };
  const codeIndex = { progress: () => progress, paused: () => userPaused, setPaused: (on) => { userPaused = on; } };
  const bar = new SearchStatusBar({ vscode, codeIndex, everyMs: 60000, onState: (s) => told.push(s) });
  assert.strictEqual(bar.state, null, 'none before it starts');
  bar.start();
  assert.deepStrictEqual([told, bar.state, items[0].text], [[{ state: 'indexing', ready: 8, copies: 10, why: null, job: null }], told[0], '$(sync~spin) Indexing 8/10']);
  bar.refresh();
  assert.strictEqual(told.length, 1, 'the same state: not told again');
  progress = Object.assign({}, progress, { waiting: 1, job: { root: '/git/z', phase: 'keywords', done: 1, total: 4 } }); bar.refresh();
  assert.deepStrictEqual(told.pop(), { state: 'indexing', ready: 9, copies: 10, why: null, job: { name: 'z', phase: 'files', done: 1, total: 4 } });
  bar.toggle();
  assert.deepStrictEqual([userPaused, told.pop().state], [true, 'paused'], 'a click pauses, and says so');
  progress = Object.assign({}, progress, { waiting: 0 }); bar.refresh();
  assert.deepStrictEqual([told.pop(), bar.state, items[0].shown], [null, null, false], 'nothing waits: none');
  progress = Object.assign({}, progress, { waiting: 3 }); bar.refresh(); told.length = 0;
  bar.stop();
  assert.deepStrictEqual([told, bar.state], [[null], null], 'stopped: none');
  bar.stop();
  assert.deepStrictEqual(told, [null], 'and not told twice');
  codeIndex.progress = () => { throw new Error('unreadable'); };
  bar.start();
  assert.deepStrictEqual([told.length, bar.state], [1, null], 'a progress that cannot be read: none, as before');
  bar.dispose();
}

// a page's listener that throws changes nothing here: the state is kept, the next change is told, and the item stops
// and goes all the same
{
  const progress = { pid: process.pid, copies: 10, waiting: 2, paused: null, job: null };
  let userPaused = false;
  const items = [], heard = [];
  const vscode = { StatusBarAlignment: { Right: 2 }, window: { createStatusBarItem: (id) => { const it = { id, shown: false, gone: false, show() { this.shown = true; }, hide() { this.shown = false; }, dispose() { this.gone = true; } }; items.push(it); return it; } } };
  const codeIndex = { progress: () => progress, paused: () => userPaused, setPaused: (on) => { userPaused = on; } };
  const bar = new SearchStatusBar({ vscode, codeIndex, everyMs: 60000, onState: (s) => { heard.push(s); throw new Error('a page gone'); } });
  assert.doesNotThrow(() => bar.start(), 'a listener that throws: started all the same');
  assert.deepStrictEqual([heard.length, bar.state, items[0].shown], [1, heard[0], true], 'told, kept, and the item shows');
  assert.doesNotThrow(() => bar.toggle(), 'a click: paused all the same');
  assert.deepStrictEqual([heard.length, bar.state.state], [2, 'paused'], 'the next change told too');
  assert.doesNotThrow(() => bar.dispose(), 'disposed all the same');
  assert.deepStrictEqual([heard.pop(), bar.state, items[0].gone, bar.item], [null, null, true, null], 'stopped and gone, whatever the page did');
}
console.log('searchStatusBar tests passed');
