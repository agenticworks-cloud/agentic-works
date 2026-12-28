'use strict';
// The MCP client over HTTP (src/mcpHttp.js, note 823), against a made-up server on this computer.
const { test, after } = require('node:test');
const assert = require('node:assert');
const http = require('node:http');
const { McpHttp, McpHttpError, PROTOCOL_VERSION } = require('../src/mcpHttp');

const open = new Set();
after(() => { for (const s of open) { s.closeAllConnections(); s.close(); } });
const TOKEN = 'made-up-token-1234567890', KEY = 'made-up-key-0987654321';

/** A server that answers each POST with what `answer(message, request)` gives: { status, type, headers, body } or a function of the response. */
async function serve(answer) {
  const seen = [];
  const s = http.createServer((req, res) => {
    let body = '';
    req.on('data', (d) => { body += d; });
    req.on('end', () => {
      const m = body ? JSON.parse(body) : null;
      seen.push({ method: m && m.method, id: m && m.id, params: m && m.params, result: m && m.result, error: m && m.error, http: req.method, headers: req.headers });
      const a = answer(m, req, seen);
      if (typeof a === 'function') { a(res); return; }
      const { status = 200, type = 'application/json', headers = {}, body: text = '' } = a || {};
      res.writeHead(status, { ...(type ? { 'Content-Type': type } : {}), ...headers });
      res.end(typeof text === 'string' || Buffer.isBuffer(text) ? text : JSON.stringify(text));
    });
  });
  await new Promise((ok) => s.listen(0, '127.0.0.1', ok));
  open.add(s);
  return { url: `http://127.0.0.1:${s.address().port}/mcp`, seen, close: () => new Promise((ok) => { s.closeAllConnections(); s.close(ok); }) };
}
const say = (m, result) => ({ body: { jsonrpc: '2.0', id: m.id, result } }), FINE = { fine: true };
const hello = (m, headers = {}) => ({ headers, body: { jsonrpc: '2.0', id: m.id, result: { protocolVersion: '2025-03-26', capabilities: {}, serverInfo: { name: 'x', version: '1' }, instructions: 'The docs.' } } });
/** A server that shakes hands, and answers any other request with `then`; a DELETE, which has no message, with nothing. */
const usual = (then, headers) => (m, req, seen) => (!m ? { status: 204, type: '' } : m.method === 'initialize' ? hello(m, headers) : m.id === undefined || m.result !== undefined || m.error !== undefined ? { status: 202, type: '' } : then(m, req, seen));
const client = (url, opts = {}) => new McpHttp({ url, headers: () => ({ Authorization: `Bearer ${TOKEN}`, 'X-Acme-Key': KEY }), ...opts });
const fails = async (p, kind, message) => {
  const e = await p.then(() => null, (x) => x);
  assert.ok(e instanceof McpHttpError, `an McpHttpError, not ${e}`);
  assert.strictEqual(e.kind, kind, e.message);
  if (message instanceof RegExp) assert.match(e.message, message); else if (message) assert.strictEqual(e.message, message);
  assert.ok(!e.message.includes(TOKEN) && !e.message.includes(KEY), 'never the token');
  return e;
};

test('the handshake once, then each call, with the session and the version it was given', async () => {
  const s = await serve(usual((m) => say(m, { got: m.params }), { 'Mcp-Session-Id': 's-1' }));
  const c = client(s.url);
  assert.deepStrictEqual(await c.request('tools/call', { name: 'a' }), { got: { name: 'a' } });
  assert.deepStrictEqual(await c.request('tools/call', { name: 'b' }), { got: { name: 'b' } });
  assert.deepStrictEqual(s.seen.map((x) => x.method), ['initialize', 'notifications/initialized', 'tools/call', 'tools/call']);
  const [first, second, call] = s.seen;
  assert.strictEqual(first.params.protocolVersion, PROTOCOL_VERSION);
  assert.deepStrictEqual(first.params.capabilities, {});
  assert.deepStrictEqual([first.headers['mcp-session-id'], first.headers['mcp-protocol-version']], [undefined, undefined]);
  for (const x of [second, call]) assert.deepStrictEqual([x.headers['mcp-session-id'], x.headers['mcp-protocol-version']], ['s-1', '2025-03-26']);
  for (const x of s.seen) assert.deepStrictEqual([x.http, x.headers.authorization, x.headers.accept, x.headers['content-type']], ['POST', `Bearer ${TOKEN}`, 'application/json, text/event-stream', 'application/json']);
  assert.strictEqual(new Set(s.seen.filter((x) => x.id !== undefined).map((x) => x.id)).size, 3, 'an id of its own for each');
  assert.strictEqual(c.opened.instructions, 'The docs.');
  // one that names no version is told the one it was asked in
  const quiet = await serve((m) => (m.id === undefined ? { status: 202, type: '' } : say(m, FINE)));
  await client(quiet.url).request('x');
  assert.deepStrictEqual(quiet.seen.map((x) => x.headers['mcp-protocol-version']), [undefined, PROTOCOL_VERSION, PROTOCOL_VERSION]);
});

test('two calls at once share one handshake, and each gets its own answer', async () => {
  const s = await serve(usual((m) => (res) => setTimeout(() => { res.writeHead(200, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(say(m, { n: m.params.n }).body)); }, m.params.n === 1 ? 60 : 5)));
  const c = client(s.url);
  assert.deepStrictEqual(await Promise.all([c.request('x', { n: 1 }), c.request('x', { n: 2 })]), [{ n: 1 }, { n: 2 }]);
  assert.strictEqual(s.seen.filter((x) => x.method === 'initialize').length, 1);
});

test('an answer as an event stream: split anywhere, among other messages, and the server\'s own requests are answered', async () => {
  const s = await serve(usual((m) => (res) => {
    res.writeHead(200, { 'Content-Type': 'text/event-stream; charset=utf-8' });
    const text = ': a comment\r\n\r\nevent: message\r\ndata: {"jsonrpc":"2.0","method":"notifications/progress","params":{}}\r\n\r\n'
      + 'data:{"jsonrpc":"2.0","id":"p1","method":"ping"}\n\ndata: {"jsonrpc":"2.0","id":"q1","method":"sampling/createMessage","params":{}}\n\n'
      + `id: 7\ndata: {"jsonrpc":"2.0","id":${m.id},\ndata: "result":{"said":"caf\u00e9 \u2615"}}\n\n`;
    const bytes = Buffer.from(text), cut = bytes.indexOf(Buffer.from('\u2615')) + 1;
    res.write(bytes.subarray(0, 30)); setTimeout(() => { res.write(bytes.subarray(30, cut)); setTimeout(() => res.write(bytes.subarray(cut)), 15); }, 15);   // left open: the answer ends the wait
  }));
  const c = client(s.url, { callMs: 4000 });
  assert.deepStrictEqual(await c.request('x', {}), { said: 'caf\u00e9 \u2615' });
  for (let i = 0; i < 50 && s.seen.length < 5; i++) await new Promise((ok) => setTimeout(ok, 10));
  assert.deepStrictEqual(s.seen.slice(3).map((x) => [x.id, x.result, x.error && x.error.code]).sort(), [['p1', {}, undefined], ['q1', undefined, -32601]]);
});

test('a server that asks without end is answered a hundred times in one stream', async () => {
  const pings = Array.from({ length: 300 }, (_, i) => `data: {"jsonrpc":"2.0","id":"p${i}","method":"ping"}\n\n`).join('');
  const s = await serve(usual((m) => ({ type: 'text/event-stream', body: `${pings}data: ${JSON.stringify(say(m, FINE).body)}\n\n` })));
  assert.deepStrictEqual(await client(s.url).request('x'), FINE);
  const answered = () => s.seen.filter((x) => x.result).length;
  for (let i = 0; i < 200 && answered() < 100; i++) await new Promise((ok) => setTimeout(ok, 10));
  await new Promise((ok) => setTimeout(ok, 100));
  assert.strictEqual(answered(), 100);
});

test('a stream that ends without the answer, and an answer that is none', async () => {
  const s = await serve(usual((m) => ({ stream: { type: 'text/event-stream', body: 'data: {"jsonrpc":"2.0","method":"x"}\n\n' }, words: { body: 'not JSON' }, other: { body: { jsonrpc: '2.0', id: 999, result: {} } }, empty: { body: '' }, bare: say(m, 1), nothing: say(m, null), list: say(m, [1]) }[m.method])));
  const c = client(s.url);
  for (const m of ['stream', 'words', 'other', 'empty', 'bare', 'nothing', 'list']) await fails(c.request(m), 'server', 'it sent no answer that could be read');
});

test('an answer without end is given up', async () => {
  const piece = Buffer.alloc(1 << 20, 0x20);
  for (const [type, status, said] of [['application/json', 200, 'it sent no answer that could be read'], ['text/event-stream', 200, 'it sent no answer that could be read'], ['text/plain', 500, 'HTTP 500']]) {
    const s = await serve(usual(() => (res) => { res.writeHead(status, { 'Content-Type': type }); const more = () => { while (res.write(piece)); }; res.on('drain', more); more(); }));
    await fails(client(s.url, { callMs: 10000 }).request('x'), 'server', said);
  }
});

test('a session that is gone is opened anew, and the call sent once more; a second time it is an error', async () => {
  let given = 0, gone = 1, status = 404;
  const s = await serve((m) => {
    if (m.method === 'initialize') return hello(m, { 'Mcp-Session-Id': `s-${++given}` });
    if (m.id === undefined) return { status: 202, type: '' };
    return gone-- > 0 ? { status, body: { jsonrpc: '2.0', id: null, error: { code: -32001, message: 'Session not found' } } } : say(m, FINE);
  });
  const c = client(s.url);
  gone = 0; assert.deepStrictEqual(await c.request('x'), FINE);
  gone = 1; assert.deepStrictEqual(await c.request('x'), FINE);
  assert.strictEqual(given, 2);
  assert.strictEqual(s.seen.at(-1).headers['mcp-session-id'], 's-2');
  gone = 1; status = 400; assert.deepStrictEqual(await c.request('x'), FINE, 'some say 400');
  gone = 5; await fails(c.request('x'), 'server', 'Session not found');
  assert.strictEqual(given, 4, 'opened anew once more, not for ever');
  // a 400 that says nothing of a session is the server's word on the call: nothing is sent twice
  const strict = await serve(usual(() => ({ status: 400, type: 'text/plain', body: 'limit must be a number' }), { 'Mcp-Session-Id': 's' }));
  await fails(client(strict.url).request('x'), 'server', 'limit must be a number');
  assert.strictEqual(strict.seen.length, 3);
  // with no session id a 404 is the server's own answer: nothing is sent twice
  const plain = await serve(usual(() => ({ status: 404, type: 'text/plain', body: 'no such thing' })));
  await fails(client(plain.url).request('x'), 'server', 'no such thing');
  assert.strictEqual(plain.seen.length, 3);
});

test('done with the server: one that gave a session is told so, once, and waited for a moment at most', async () => {
  const s = await serve(usual((m) => say(m, FINE), { 'Mcp-Session-Id': 's-1' })), c = client(s.url);
  await c.close(); assert.strictEqual(s.seen.length, 0, 'never opened');
  await c.request('x'); await c.close(); await c.close();
  const last = s.seen.at(-1), h = last.headers;
  assert.deepStrictEqual([s.seen.length, last.http, h['mcp-session-id'], h['mcp-protocol-version'], h.authorization], [4, 'DELETE', 's-1', '2025-03-26', `Bearer ${TOKEN}`]);
  await c.request('x'); assert.strictEqual(s.seen.at(-3).method, 'initialize', 'used again, it shakes hands again');
  const plain = await serve(usual((m) => say(m, FINE))), p = client(plain.url);
  await p.request('x'); await p.close(); assert.strictEqual(plain.seen.length, 3, 'no session, nothing to end');
  // a server that says nothing to it, one that is gone, and one that sends it on, where the sign-in may not go
  const silent = await serve((m, ...a) => (m ? usual((x) => say(x, FINE), { 'Mcp-Session-Id': 's' })(m, ...a) : () => {})), q = client(silent.url);
  await q.request('x'); const t0 = Date.now(); await q.close(); const took = Date.now() - t0; assert.ok(took > 900 && took < 5000, String(took));
  await q.request('x'); await silent.close(); await q.close();
  const far = await serve(() => null), on = await serve((m, ...a) => (m ? usual((x) => say(x, FINE), { 'Mcp-Session-Id': 's' })(m, ...a) : { status: 307, headers: { Location: far.url } })), r = client(on.url);
  await r.request('x'); await r.close(); assert.strictEqual(far.seen.length, 0);
  // a session whose handshake failed half way is one too
  const half = await serve((m) => (!m ? { status: 204, type: '' } : m.method === 'initialize' ? hello(m, { 'Mcp-Session-Id': 's' }) : { status: 503, type: '' })), t = client(half.url);
  await fails(t.request('x'), 'server', 'HTTP 503').catch(() => {}); await t.close(); assert.strictEqual(half.seen.at(-1).http, 'DELETE');
});

test('a refused sign-in, to the handshake or to a call: 401, 403, a way to a sign-in page, or the page itself', async () => {
  for (const [a, said] of [
    [{ status: 401 }, '401'], [{ status: 403, body: 'no' }, '403'],
    [{ status: 302, headers: { Location: 'https://login.example/authorize?x=1' } }, '302, a way to another page'],
    [{ status: 200, type: 'text/html; charset=utf-8', body: '<html>Sign in</html>' }, 'a web page in place of an answer'],
  ]) {
    const atOnce = await serve(() => a);
    await fails(client(atOnce.url).request('x'), 'signIn', said);
    assert.strictEqual(atOnce.seen.length, 1, 'nothing more is sent');
    const later = await serve(usual(() => a, { 'Mcp-Session-Id': 's' }));
    await fails(client(later.url).request('x'), 'signIn', said);
  }
});

test('a server that can\'t be reached, or says nothing', async () => {
  const s = await serve(() => null); await s.close();
  await fails(client(s.url).request('x'), 'unreachable', /ECONNREFUSED|refused/);
  const silent = await serve(() => () => {});
  await fails(client(silent.url, { connectMs: 80 }).request('x'), 'unreachable', 'no answer in 0.08 s');
  // the handshake's two requests have one limit: the second doesn't get as long again
  const half = await serve((m) => (m.method !== 'initialize' ? () => {} : (res) => setTimeout(() => { res.writeHead(200, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(hello(m).body)); }, 140)));
  const p = fails(client(half.url, { connectMs: 200 }).request('x'), 'unreachable', 'no answer in 0.2 s');
  assert.notStrictEqual(await Promise.race([p, new Promise((ok) => setTimeout(() => ok('late'), 300))]), 'late'); assert.strictEqual(half.seen.length, 2);
  const slow = await serve(usual(() => () => {}));
  await fails(client(slow.url, { callMs: 90 }).request('x', {}, { signal: new AbortController().signal }), 'unreachable', 'no answer in 0.09 s');
  let n = 0; const back = await serve((m, ...a) => (m.method === 'initialize' && !n++ ? { status: 503, type: '' } : usual((x) => say(x, FINE))(m, ...a))), c = client(back.url);
  await fails(c.request('x'), 'server', 'HTTP 503'); assert.deepStrictEqual(await c.request('x'), FINE, 'back again: the next call shakes hands anew');
});

test('the server\'s own errors: its words, at most 500 characters, never a page\'s', async () => {
  const answers = {
    rpc: (m) => ({ body: { jsonrpc: '2.0', id: m.id, error: { code: -32602, message: 'No skill of that name' } } }),
    long: () => ({ status: 500, type: 'text/plain', body: 'x'.repeat(900) }),
    page: () => ({ status: 502, type: 'text/html', body: '<html>Bad gateway</html>' }),
    none: () => ({ status: 503, type: '' }),
    leak: () => ({ status: 500, type: 'text/plain', body: `bad header Bearer ${TOKEN}, ${KEY}` }),
    pieces: () => (res) => { res.writeHead(500, { 'Content-Type': 'text/plain' }); res.write('in two '); setTimeout(() => res.end('pieces'), 20); },
    word: () => ({ status: 500, body: { error: 'Bearer of bad news' } }),
  };
  const s = await serve(usual((m) => answers[m.method](m))), c = client(s.url);
  await fails(c.request('rpc'), 'server', 'No skill of that name');
  assert.strictEqual((await fails(c.request('long'), 'server')).message.length, 500);
  await fails(c.request('page'), 'server', 'HTTP 502');
  await fails(c.request('none'), 'server', 'HTTP 503');
  await fails(c.request('leak'), 'server', 'bad header \u2026, \u2026');
  await fails(c.request('pieces'), 'server', 'in two pieces');
  await fails(c.request('word'), 'server', 'Bearer of bad news');
});

test('stopped by the caller, and headers read anew for each call: a new sign-in opens a new session', async () => {
  const s = await serve(usual((m) => (m.method === 'slow' ? () => {} : say(m, FINE)), { 'Mcp-Session-Id': 's' }));
  const stop = new AbortController(), c = client(s.url), p = c.request('slow', {}, { signal: stop.signal });
  setTimeout(() => stop.abort(), 40);
  await fails(p, 'stopped');
  let token = 'first-token-123456';
  const d = new McpHttp({ url: s.url, headers: () => ({ Authorization: `Bearer ${token}` }) });
  await d.request('x'); await d.request('x');
  token = 'second-token-123456'; await d.request('x');
  assert.deepStrictEqual(s.seen.filter((x) => x.method === 'initialize').slice(1).map((x) => x.headers.authorization), ['Bearer first-token-123456', 'Bearer second-token-123456']);
  // a header Node refuses says why without its value
  await fails(new McpHttp({ url: s.url, headers: () => ({ Authorization: `Bearer ${TOKEN}\n${TOKEN}` }) }).request('x'), 'unreachable');
});
