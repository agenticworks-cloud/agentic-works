'use strict';
const test = require('node:test');
const assert = require('node:assert');
const { createGraph, GraphError } = require('../src/graph');

const blob = (status, buf, headers) => new Response(buf, { status, headers });
const make = (answers) => {
  const calls = [];
  const fetch = async (url, init) => { calls.push({ url, init }); const a = answers.shift(); return typeof a === 'function' ? a() : a; };
  const tokens = { accessToken: async () => 'tok', refresh: async () => 'fresh' };
  return { graph: createGraph({ tokens, fetch }), calls };
};

test('bytes returns the body and its type, with the token and no Prefer header', async () => {
  const { graph, calls } = make([blob(200, Buffer.from([1, 2, 3]), { 'content-type': 'image/jpeg; charset=x' })]);
  const out = await graph.bytes('/users/u1/photo/$value');
  assert.deepStrictEqual([...out.buf], [1, 2, 3]);
  assert.strictEqual(out.type, 'image/jpeg');
  assert.strictEqual(calls[0].url, 'https://graph.microsoft.com/v1.0/users/u1/photo/$value');
  assert.strictEqual(calls[0].init.headers.Authorization, 'Bearer tok');
  assert.strictEqual(calls[0].init.headers.Prefer, undefined);
});

test('bytes refreshes the token once on a 401', async () => {
  const { graph, calls } = make([blob(401, ''), blob(200, Buffer.from([9]), { 'content-type': 'image/png' })]);
  const out = await graph.bytes('/users/u1/photo/$value');
  assert.strictEqual(out.type, 'image/png');
  assert.strictEqual(calls[1].init.headers.Authorization, 'Bearer fresh');
});

test('bytes rejects a 404 as a GraphError with its status', async () => {
  const { graph } = make([blob(404, '')]);
  await assert.rejects(graph.bytes('/users/u1/photo/$value'), (e) => e instanceof GraphError && e.status === 404);
});

test('bytes rejects more than max, by content-length and by actual length', async () => {
  const a = make([blob(200, Buffer.alloc(10), { 'content-type': 'image/jpeg', 'content-length': '10' })]);
  await assert.rejects(a.graph.bytes('/p', { max: 5 }), /too large|too big/i);
  const b = make([blob(200, Buffer.alloc(10), { 'content-type': 'image/jpeg' })]);
  await assert.rejects(b.graph.bytes('/p', { max: 5 }), /too large|too big/i);
});
