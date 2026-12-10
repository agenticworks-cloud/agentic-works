'use strict';
const test = require('node:test');
const assert = require('node:assert');
const { createPager } = require('../src/pager');

const msg = (id, conversationId) => ({ id, conversationId });
const [a1, a2, b1, c1] = [msg('a1', 'A'), msg('a2', 'A'), msg('b1', 'B'), msg('c1', 'C')];

/** A fetchPage over fixed pages; `calls` records what it was asked. */
function source(pages) {
  const calls = [];
  const fetchPage = async (next) => {
    calls.push(next);
    const i = next === undefined ? 0 : Number(next);
    return { messages: pages[i], next: i + 1 < pages.length ? String(i + 1) : null };
  };
  return { fetchPage, calls };
}

test('take gives one row per thread, the first email of each, in the order of the pages', async () => {
  const pager = createPager(source([[a1, b1, a2], [c1]]).fetchPage);
  assert.deepStrictEqual(await pager.take(2), { rows: [a1, b1], done: false });
  assert.deepStrictEqual(await pager.take(2), { rows: [c1], done: true });
});

test('a thread whose emails span pages is one row, never given again', async () => {
  const pager = createPager(source([[a1, b1], [a2, c1]]).fetchPage);
  assert.deepStrictEqual((await pager.take(2)).rows, [a1, b1]);
  assert.deepStrictEqual(await pager.take(2), { rows: [c1], done: true });
});

test('a take stops at n rows and keeps the rest of the page', async () => {
  const all = ['A', 'B', 'C', 'D', 'E'].map((c) => msg(c.toLowerCase() + '1', c));
  const { fetchPage, calls } = source([all]);
  const pager = createPager(fetchPage);
  assert.deepStrictEqual((await pager.take(2)).rows, all.slice(0, 2));
  assert.deepStrictEqual((await pager.take(2)).rows, all.slice(2, 4));
  assert.strictEqual(calls.length, 1);
});

test('a take that fails changes nothing', async () => {
  let failed = false;
  const fetchPage = async (next) => {
    if (next === undefined) return { messages: [a1, b1], next: 'p2' };
    if (!failed) { failed = true; throw new Error('boom'); }
    return { messages: [c1], next: null };
  };
  const pager = createPager(fetchPage);
  await assert.rejects(pager.take(3), /boom/);
  assert.deepStrictEqual(await pager.take(3), { rows: [a1, b1, c1], done: true });
});

test('an empty source is done at once', async () => {
  const pager = createPager(source([[]]).fetchPage);
  assert.deepStrictEqual(await pager.take(25), { rows: [], done: true });
});
