'use strict';
const test = require('node:test'); const assert = require('node:assert');
const { createGraph, GraphError, GraphTimeout } = require('../src/graph');
const { Offline } = require('../src/tokenStore');

function tokens() { let n = 1; const t = { refreshed: 0, accessToken: async () => 't' + n, refresh: async () => { t.refreshed++; n++; return 't' + n; } }; return t; }
const json = (status, body, headers) => new Response(body === null ? null : JSON.stringify(body), { status, headers: Object.assign({ 'content-type': 'application/json' }, headers) });
function fakeFetch(answers) {
  const calls = [];
  const f = async (url, init) => { calls.push({ url, init }); const a = answers[Math.min(calls.length - 1, answers.length - 1)]; return typeof a === 'function' ? a(url, init) : a; };
  f.calls = calls; return f;
}

test('bearer header and json', async () => {
  const fetch = fakeFetch([json(200, { id: 'me' })]);
  const g = createGraph({ tokens: tokens(), fetch });
  assert.deepStrictEqual(await g.get('/me'), { id: 'me' });
  assert.strictEqual(fetch.calls[0].url, 'https://graph.microsoft.com/v1.0/me');
  assert.strictEqual(fetch.calls[0].init.headers.Authorization, 'Bearer t1');
});

test('post sends json, 204 is null', async () => {
  const fetch = fakeFetch([new Response(null, { status: 204 })]);
  const g = createGraph({ tokens: tokens(), fetch });
  assert.strictEqual(await g.post('/x', { a: 1 }), null);
  assert.strictEqual(fetch.calls[0].init.method, 'POST');
  assert.strictEqual(fetch.calls[0].init.body, '{"a":1}');
  assert.strictEqual(fetch.calls[0].init.headers['Content-Type'], 'application/json');
});

test('del deletes, with no body, and says when there was nothing', async () => {
  const fetch = fakeFetch([new Response(null, { status: 204 }), json(404, { error: { code: 'ErrorItemNotFound' } })]);
  const g = createGraph({ tokens: tokens(), fetch });
  assert.strictEqual(await g.del('/me/events/x'), null);
  assert.deepStrictEqual([fetch.calls[0].init.method, fetch.calls[0].init.body], ['DELETE', undefined]);
  await assert.rejects(g.del('/me/events/x'), (e) => e.status === 404);
});

test('action posts with no body', async () => {
  const fetch = fakeFetch([new Response(null, { status: 204 })]);
  const g = createGraph({ tokens: tokens(), fetch });
  assert.strictEqual(await g.action('/x/softDelete'), null);
  const { method, body, headers } = fetch.calls[0].init;
  assert.deepStrictEqual([method, body, headers['Content-Type']], ['POST', undefined, undefined]);
});

test('401 refreshes once and retries', async () => {
  const tk = tokens();
  const fetch = fakeFetch([json(401, { error: { code: 'InvalidAuthenticationToken' } }), json(200, { ok: 1 })]);
  assert.deepStrictEqual(await createGraph({ tokens: tk, fetch }).get('/me'), { ok: 1 });
  assert.strictEqual(fetch.calls[1].init.headers.Authorization, 'Bearer t2');
  const again = fakeFetch([json(401, {})]);
  await assert.rejects(createGraph({ tokens: tokens(), fetch: again }).get('/me'), (e) => e instanceof GraphError && e.status === 401);
  assert.strictEqual(again.calls.length, 2);
});

test("a get with text asks for an event's or an email's body as plain text, after a refresh too; no other request does", async () => {
  const fetch = fakeFetch([json(401, {}), () => json(200, { ok: 1 })]);
  const g = createGraph({ tokens: tokens(), fetch });
  assert.deepStrictEqual(await g.get('/me/events/x', { text: true }), { ok: 1 });
  assert.deepStrictEqual(fetch.calls.map((c) => c.init.headers.Prefer), ['outlook.body-content-type="text"', 'outlook.body-content-type="text"']);
  await g.get('/me'); await g.post('/me/events', { a: 1 }); await g.getAll('/me/chats', 10);
  assert.deepStrictEqual(fetch.calls.slice(2).map((c) => c.init.headers.Prefer), [undefined, undefined, undefined]);
});

test('429 carries retry-after', async () => {
  const fetch = fakeFetch([json(429, { error: { code: 'TooManyRequests' } }, { 'Retry-After': '7' })]);
  await assert.rejects(createGraph({ tokens: tokens(), fetch }).get('/me'), (e) => e instanceof GraphError && e.status === 429 && e.retryAfterMs === 7000 && e.code === 'TooManyRequests');
});

test('timeout aborts', async () => {
  const fetch = fakeFetch([(url, init) => new Promise((_, reject) => init.signal.addEventListener('abort', () => reject(Object.assign(new Error('aborted'), { name: 'AbortError' }))))]);
  await assert.rejects(createGraph({ tokens: tokens(), fetch, timeoutMs: 20 }).get('/me'), GraphTimeout);
});

test('a large body, as a message with images, is given longer: on a slow line it is still going out when a small one would have its answer', async () => {
  const fetch = fakeFetch([(url, init) => new Promise((resolve, reject) => {
    const t = setTimeout(() => resolve(json(200, { id: 'n' })), 150);
    init.signal.addEventListener('abort', () => { clearTimeout(t); reject(new Error('aborted')); });
  })]);
  const g = createGraph({ tokens: tokens(), fetch, timeoutMs: 20 });
  await assert.rejects(g.post('/x', { text: 'hi' }), GraphTimeout);
  assert.deepStrictEqual(await g.post('/x', { image: 'A'.repeat(50000) }), { id: 'n' });
});

test('network failure is Offline', async () => {
  const fetch = fakeFetch([() => { throw new TypeError('fetch failed'); }]);
  await assert.rejects(createGraph({ tokens: tokens(), fetch }).get('/me'), Offline);
});

test('an answer cut off while it is read is Offline too, whatever it began to say', async () => {
  const cut = (status) => new Response(new ReadableStream({ start: (c) => c.error(new TypeError('terminated')) }), { status });
  for (const status of [200, 201, 503]) await assert.rejects(createGraph({ tokens: tokens(), fetch: fakeFetch([cut(status)]) }).post('/x', {}), Offline, String(status));
});

test('getAll follows nextLink up to max', async () => {
  const fetch = fakeFetch([json(200, { value: [1, 2], '@odata.nextLink': 'https://graph.microsoft.com/v1.0/next?p=2' }), json(200, { value: [3, 4], '@odata.nextLink': 'https://graph.microsoft.com/v1.0/next?p=3' }), json(200, { value: [5] })]);
  assert.deepStrictEqual(await createGraph({ tokens: tokens(), fetch }).getAll('/list', 3), [1, 2, 3]);
  assert.strictEqual(fetch.calls[1].url, 'https://graph.microsoft.com/v1.0/next?p=2');
  assert.strictEqual(fetch.calls.length, 2);
});

// ---- the time it is at Graph (serverClock.js), which its messages' times are compared with
const blob = (status, buf, headers) => new Response(buf, { status, headers });

test("now is Graph's own time on a computer whose clock is off, from the Date of any answer; a download says nothing of it", async () => {
  const AT = Date.parse('2026-11-18T16:00:00Z'), here = AT + 10 * 60000, date = new Date(AT).toUTCString();
  const graph = (...answers) => createGraph({ tokens: tokens(), fetch: fakeFetch(answers), now: () => here });
  assert.strictEqual(graph(json(200, {})).now(), here, "before its first answer, this computer's");
  for (const status of [200, 201, 204, 400, 401, 403, 429, 503]) {
    const g = graph(json(status, status === 204 ? null : {}, { date }));
    await g.get('/me').catch(() => {});
    assert.strictEqual(g.now(), AT, String(status));
  }
  const renewed = graph(json(401, {}), json(200, {}, { date }));
  await renewed.get('/me');
  assert.strictEqual(renewed.now(), AT, 'asked again with a new token');
  // one that is right, however long an answer dated at its start takes
  let clock = AT;
  const slow = createGraph({ tokens: tokens(), fetch: async () => { clock += 20000; return json(200, {}, { date }); }, now: () => clock });
  await slow.get('/me');
  assert.strictEqual(slow.now(), clock, 'a slow answer');
  // a file or an image can come from another host, dated as its copy there was made
  for (const read of ['bytes', 'stream']) {
    const file = () => blob(200, Buffer.from('x'), { date }), elsewhere = json(302, null, { location: 'https://files.example.com/x' });
    for (const [from, ...answers] of [['Graph', file()], ['another host', elsewhere, file()]]) {
      const g = graph(...answers);
      await g[read]('/shares/u!x/driveItem/content');
      assert.strictEqual(g.now(), here, `${read}, from ${from}`);
    }
  }
});

// ---- bytes: an image or a file's content (design 310, "Images and files")

test('bytes: the body and its type, with the token', async () => {
  const fetch = fakeFetch([blob(200, Buffer.from('PNG!'), { 'content-type': 'image/png; charset=binary' })]);
  const r = await createGraph({ tokens: tokens(), fetch }).bytes('/chats/c/messages/m/hostedContents/h/$value');
  assert.deepStrictEqual([r.buf.toString(), r.type], ['PNG!', 'image/png']);
  assert.strictEqual(fetch.calls[0].url, 'https://graph.microsoft.com/v1.0/chats/c/messages/m/hostedContents/h/$value');
  assert.strictEqual(fetch.calls[0].init.headers.Authorization, 'Bearer t1');
});

test('bytes: a redirect to a pre-authenticated download is followed without the token', async () => {
  const fetch = fakeFetch([blob(302, null, { location: 'https://acme-my.sharepoint.com/dl/1?tempauth=x' }), blob(200, Buffer.from('doc'), { 'content-type': 'application/pdf' })]);
  const r = await createGraph({ tokens: tokens(), fetch }).bytes('/shares/u!x/driveItem/content');
  assert.strictEqual(r.buf.toString(), 'doc');
  assert.strictEqual(fetch.calls[0].init.redirect, 'manual');
  assert.strictEqual(fetch.calls[1].url, 'https://acme-my.sharepoint.com/dl/1?tempauth=x');
  assert.strictEqual(fetch.calls[1].init.headers.Authorization, undefined);
  const again = fakeFetch([blob(401), blob(302, null, { location: 'https://acme-my.sharepoint.com/dl/1' }), blob(200, Buffer.from('doc'))]);
  assert.strictEqual((await createGraph({ tokens: tokens(), fetch: again }).bytes('/shares/u!x/driveItem/content')).buf.toString(), 'doc');
  assert.deepStrictEqual(again.calls.slice(0, 2).map((c) => c.init.redirect), ['manual', 'manual'], 'also when it is asked again after a 401');
});

test('bytes: a redirect that is not https is refused', async () => {
  const fetch = fakeFetch([blob(302, null, { location: 'http://acme.example/dl' })]);
  await assert.rejects(createGraph({ tokens: tokens(), fetch }).bytes('/shares/u!x/driveItem/content'), (e) => e instanceof GraphError);
  assert.strictEqual(fetch.calls.length, 1);
});

test('bytes: without auth, no token goes; an error status is a GraphError', async () => {
  const fetch = fakeFetch([blob(403, Buffer.from('no'))]);
  await assert.rejects(createGraph({ tokens: tokens(), fetch }).bytes('https://acme.sharepoint.com/thumb/1', { auth: false }), (e) => e instanceof GraphError && e.status === 403);
  assert.strictEqual(fetch.calls[0].init.headers.Authorization, undefined);
});

test('bytes: more than max is TooBig, from its length or its body', async () => {
  const { TooBig } = require('../src/graph');
  const big = createGraph({ tokens: tokens(), fetch: fakeFetch([blob(200, Buffer.alloc(10), { 'content-length': '10' })]) });
  await assert.rejects(big.bytes('/x', { max: 5 }), (e) => e instanceof TooBig && e.size === 10);
  const unsaid = createGraph({ tokens: tokens(), fetch: fakeFetch([blob(200, Buffer.alloc(10))]) });
  await assert.rejects(unsaid.bytes('/x', { max: 5 }), (e) => e instanceof TooBig);
});

// ---- stream: a file's content as it arrives, for Download and Open (design 310, "Images and files")
test('stream: the body as it arrives and its type; a redirect followed without the token, https only; an error status is a GraphError', async () => {
  const { Readable } = require('stream');
  const fetch = fakeFetch([blob(302, null, { location: 'https://acme-my.sharepoint.com/dl/1?tempauth=x' }), blob(200, Buffer.from('doc'), { 'content-type': 'application/pdf; q=1' })]);
  const s = await createGraph({ tokens: tokens(), fetch }).stream('/shares/u!x/driveItem/content');
  assert.ok(s.body instanceof Readable);
  const chunks = [];
  for await (const c of s.body) chunks.push(c);
  assert.deepStrictEqual([Buffer.concat(chunks).toString(), s.type], ['doc', 'application/pdf']);
  assert.strictEqual(fetch.calls[0].init.headers.Authorization, 'Bearer t1');
  assert.strictEqual(fetch.calls[0].init.redirect, 'manual');
  assert.strictEqual(fetch.calls[1].init.headers.Authorization, undefined);
  const http = fakeFetch([blob(302, null, { location: 'http://acme.example/dl' })]);
  await assert.rejects(createGraph({ tokens: tokens(), fetch: http }).stream('/shares/u!x/driveItem/content'), (e) => e instanceof GraphError);
  assert.strictEqual(http.calls.length, 1);
  await assert.rejects(createGraph({ tokens: tokens(), fetch: fakeFetch([blob(404, null)]) }).stream('/x'), (e) => e instanceof GraphError && e.status === 404);
});

test('stream: an answer with no body is an empty stream', async () => {
  const s = await createGraph({ tokens: tokens(), fetch: fakeFetch([blob(200, null, { 'content-type': 'text/plain' })]) }).stream('/x');
  const chunks = [];
  for await (const c of s.body) chunks.push(c);
  assert.deepStrictEqual([chunks.length, s.type], [0, 'text/plain']);
});
