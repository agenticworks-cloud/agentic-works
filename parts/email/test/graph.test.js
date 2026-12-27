'use strict';
const test = require('node:test');
const assert = require('node:assert');
const { createGraph, GraphError } = require('../src/graph');
const { createServerClock } = require('../src/serverClock');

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

// This computer's clock can be minutes off: what is compared with Microsoft's times goes by its own, which its answers tell
test("any answer tells the time at Microsoft, a refusal's and a sent reply's too, from when the request left to when it came in", async () => {
  const AHEAD = 10 * 60000, get = (g) => g.get('/me');
  let t = Date.parse('2026-12-06T16:00:00Z');
  const now = () => t, takes = (ms, x) => { t += ms; return x; };
  const dated = (off, status = 200) => new Response(status === 202 ? null : '{}', { status, headers: { date: new Date(t - off).toUTCString() } });
  for (const { what, ask = get, off = AHEAD, answers = [() => dated(off)], tokenMs = 0 } of [
    { what: 'a read' },
    { what: 'a page of a list', ask: (g) => g.getAll('/me/messages') },
    { what: 'a reply that was taken', ask: (g) => g.post('/me/messages/m1/reply', {}), answers: [() => dated(AHEAD, 202)] },
    { what: 'a refusal', answers: [() => dated(AHEAD, 403)] },
    { what: 'Microsoft busy', answers: [() => dated(AHEAD, 503)] },
    { what: 'a 401, though the request after it gets no answer', answers: [() => dated(AHEAD, 401), () => { throw new TypeError('fetch failed'); }] },
    { what: 'the request after a 401', answers: [() => new Response('{}', { status: 401 }), () => dated(AHEAD)] },
    { what: 'a slow one, dated as it began, on a clock that is right', off: 0, answers: [() => { const r = dated(0); return takes(20000, r); }] },
    { what: "one whose token was slow, on a clock 10 s ahead", off: 10000, tokenMs: 20000 },
    { what: 'one with no date', off: 0, answers: [() => new Response('{}')] },
    { what: 'a photo, whose bytes can come from another host', ask: (g) => g.bytes('/users/u1/photo/$value'), off: 0, answers: [() => dated(AHEAD)] },
  ]) {
    const clock = createServerClock({ now });
    const token = async () => takes(tokenMs, 'tok');
    const left = answers.slice();
    const graph = createGraph({ tokens: { accessToken: token, refresh: token }, fetch: async () => left.shift()(), now, clock });
    await ask(graph).catch(() => {});
    assert.strictEqual(left.length, 0, what);
    assert.strictEqual(new Date(clock.now()).toISOString(), new Date(t - off).toISOString(), what);
  }
});

test('bytes rejects more than max, by content-length and by actual length', async () => {
  const a = make([blob(200, Buffer.alloc(10), { 'content-type': 'image/jpeg', 'content-length': '10' })]);
  await assert.rejects(a.graph.bytes('/p', { max: 5 }), /too large|too big/i);
  const b = make([blob(200, Buffer.alloc(10), { 'content-type': 'image/jpeg' })]);
  await assert.rejects(b.graph.bytes('/p', { max: 5 }), /too large|too big/i);
});
