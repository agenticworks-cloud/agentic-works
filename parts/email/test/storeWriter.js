'use strict';
// A second window for store.test.js and thread.test.js: a separate process writing to the same folder.
// Usage: node storeWriter.js <dir> <put|clear|count> <writer id>, or node storeWriter.js <dir> hold <ms>
// count: 200 changes of one reply's record, each adding one to its counter under the record's lock; a change that finds
// the lock held by the other window waits a millisecond and is made again.
// hold: takes conv-1's reply lock and holds it for <ms> ms, as a window slow in the middle of a step would.
const { createStore } = require('../src/store');
const [dir, mode, id] = process.argv.slice(2);
const s = createStore({ dir, now: Date.now });
const pause = (ms = 1) => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);
if (mode === 'hold') s.update('conv-1', () => { pause(Number(id)); return undefined; });
if (mode === 'count') {
  for (let i = 0; i < 200; i++) {
    while (!s.update('conv-count', (r) => ({ conversationId: 'conv-count', n: ((r && r.n) || 0) + 1 })).ok) pause();
  }
}
for (let i = 0; i < 50 && mode !== 'count' && mode !== 'hold'; i++) {
  if (mode === 'put') {
    s.put({ id: `${id}-${i}`, conversationId: `conv-${id}-${i}`, receivedDateTime: '2026-12-01T10:00:00Z',
      from: { name: 'Ana Silva', address: 'ana.silva@example.com' }, subject: 'Acme', preview: '', webLink: 'https://example.com', state: 'counting' });
  } else s.clear(`conv-${id}-${i}`);
}
s.dispose();
