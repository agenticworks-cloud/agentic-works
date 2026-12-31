'use strict';
const test = require('node:test'); const assert = require('node:assert');
const { SignInNeeded } = require('../src/auth');
const { JiraError, ConfluenceUnavailable, Replaced, Offline, Timeout, TooBig, createHttp } = require('../src/http');
const { createServerClock } = require('../src/serverClock');

const json = (status, body, headers = {}) => new Response(body === null ? null : JSON.stringify(body), { status, headers });
function fake(responses) {
  const calls = []; let i = 0;
  const fetch = async (url, init) => {
    calls.push({ url, init });
    const r = responses[Math.min(i++, responses.length - 1)];
    if (r instanceof Error) throw r;
    return typeof r === 'function' ? r(init) : r;
  };
  return { fetch, calls };
}
const mkAuth = (over = {}) => ({ baseUrl: () => 'https://api.example.test/ex/jira/c1', siteUrl: () => 'https://example.atlassian.net', header: async () => 'Bearer t', onUnauthorized: async () => true, ...over });

test('get retries once after onUnauthorized true, and a second 401 throws SignInNeeded', async () => {
  let n = 0; const f = fake([json(401, {}), json(200, { ok: 1 })]);
  const http = createHttp({ auth: mkAuth({ onUnauthorized: async () => { n++; return true; } }), fetch: f.fetch });
  assert.deepStrictEqual(await http.get('/rest/api/3/myself'), { ok: 1 });
  assert.strictEqual(f.calls.length, 2); assert.strictEqual(n, 1);
  const g = fake([json(401, {}), json(401, {})]);
  const h = createHttp({ auth: mkAuth(), fetch: g.fetch });
  await assert.rejects(() => h.get('/x'), (e) => e instanceof SignInNeeded && e.reason === 'rejected');
  assert.strictEqual(g.calls.length, 2);
});
test('get with onUnauthorized false does not retry and throws SignInNeeded', async () => {
  const f = fake([json(401, {})]);
  await assert.rejects(() => createHttp({ auth: mkAuth({ onUnauthorized: async () => false }), fetch: f.fetch }).get('/x'), SignInNeeded);
  assert.strictEqual(f.calls.length, 1);
});
test('SignInNeeded thrown by auth propagates from get and send', async () => {
  const boom = () => { throw new SignInNeeded('refreshFailed'); };
  const f = fake([() => json(401, {})]);
  const h = createHttp({ auth: mkAuth({ onUnauthorized: boom }), fetch: f.fetch });
  await assert.rejects(() => h.get('/x'), (e) => e.reason === 'refreshFailed');
  await assert.rejects(() => h.send('PUT', '/x', {}), (e) => e.reason === 'refreshFailed');
  const h2 = createHttp({ auth: mkAuth({ header: boom }), fetch: f.fetch });
  await assert.rejects(() => h2.get('/x'), SignInNeeded);
});
test('send with read:true (POST search) retries like get', async () => {
  const f = fake([json(401, {}), json(200, { ok: 1 })]);
  const h = createHttp({ auth: mkAuth(), fetch: f.fetch });
  assert.deepStrictEqual(await h.send('POST', '/x', { a: 1 }, { read: true }), { ok: 1 });
  assert.strictEqual(f.calls.length, 2);
});
test('send on 401 calls onUnauthorized and throws JiraError 401 without resending', async () => {
  let n = 0; const f = fake([json(401, {}), json(200, {})]);
  const h = createHttp({ auth: mkAuth({ onUnauthorized: async () => { n++; return true; } }), fetch: f.fetch });
  await assert.rejects(() => h.send('POST', '/x', { a: 1 }), (e) => e instanceof JiraError && e.status === 401);
  assert.strictEqual(f.calls.length, 1); assert.strictEqual(n, 1);
});
// Another token may have been handed out by the time a refusal comes, so each says what its own request was sent with
test('onUnauthorized hears what the refused request was sent with: a read, a search and a change that are out at once', async () => {
  let n = 0; const heard = [], f = fake([() => json(401, {})]);
  const h = createHttp({ auth: mkAuth({ header: async () => `Bearer t${++n}`, onUnauthorized: async (sent) => { heard.push(sent); return false; } }), fetch: f.fetch });
  const asked = [h.get('/a'), h.send('POST', '/b', {}, { read: true }), h.send('PUT', '/c', {})];
  for (const p of asked) await assert.rejects(p);
  assert.deepStrictEqual(f.calls.map((c) => c.init.headers.Authorization), ['Bearer t1', 'Bearer t2', 'Bearer t3']); assert.deepStrictEqual(heard.sort(), ['Bearer t1', 'Bearer t2', 'Bearer t3']);
});
test('429 carries retryAfterMs; network failure is Offline; abort is Timeout', async () => {
  const f = fake([json(429, {}, { 'Retry-After': '7' })]);
  await assert.rejects(() => createHttp({ auth: mkAuth(), fetch: f.fetch }).get('/x'), (e) => e instanceof JiraError && e.status === 429 && e.retryAfterMs === 7000);
  const g = fake([json(503, {})]);
  await assert.rejects(() => createHttp({ auth: mkAuth(), fetch: g.fetch }).get('/x'), (e) => e.status === 503 && e.retryAfterMs === null);
  const off = fake([new TypeError('fetch failed')]);
  await assert.rejects(() => createHttp({ auth: mkAuth(), fetch: off.fetch }).get('/x'), (e) => e instanceof Offline && e.name === 'Offline' && e.message === 'fetch failed');
  const hang = fake([(init) => new Promise((_, rej) => init.signal.addEventListener('abort', () => rej(new DOMException('aborted', 'AbortError'))))]);
  await assert.rejects(() => createHttp({ auth: mkAuth(), fetch: hang.fetch, timeoutMs: 20 }).get('/x'), (e) => e instanceof Timeout && e.name === 'Timeout');
});
test('an answer that comes in time is taken, and leaves no timer waiting', async () => {
  const timers = () => process.getActiveResourcesInfo().filter((what) => what === 'Timeout').length, before = timers();
  const slow = (init) => new Promise((ok, no) => { init.signal.addEventListener('abort', () => no(new DOMException('aborted', 'AbortError'))); setTimeout(() => ok(json(200, { a: 1 })), 20); });
  assert.deepStrictEqual(await createHttp({ auth: mkAuth(), fetch: fake([slow]).fetch, timeoutMs: 60000 }).get('/x'), { a: 1 });
  assert.strictEqual(timers(), before);
});
test('Jira error messages are collected', async () => {
  const f = fake([json(400, { errorMessages: ['Bad thing'], errors: { duedate: 'Invalid date' } })]);
  await assert.rejects(() => createHttp({ auth: mkAuth(), fetch: f.fetch }).send('PUT', '/x', {}), (e) => {
    assert.deepStrictEqual(e.messages, ['Bad thing', 'Invalid date']); assert.strictEqual(e.status, 400); assert.match(e.message, /Bad thing/); return true;
  });
  const g = fake([new Response('<html>', { status: 500 })]);
  await assert.rejects(() => createHttp({ auth: mkAuth(), fetch: g.fetch }).get('/x'), (e) => e.status === 500 && e.messages.length === 0);
});
test('requests use auth.baseUrl and the auth header, encode the query, and log nothing', async () => {
  const logs = []; const saved = {};
  for (const k of ['log', 'error', 'warn', 'info', 'debug']) { saved[k] = console[k]; console[k] = (...a) => logs.push(a); }
  const f = fake([json(200, { a: 1 }), json(204, null), new Response('', { status: 200 })]);
  const h = createHttp({ auth: mkAuth(), fetch: f.fetch });
  try {
    await h.get('/rest/api/3/user/search', { query: 'a b&c', skip: undefined, n: 5 });
    assert.strictEqual(await h.send('PUT', '/rest/api/3/issue/DEMO-1', { fields: {} }), null);
    assert.strictEqual(await h.get('/empty'), null);
  } finally { Object.assign(console, saved); }
  assert.strictEqual(f.calls[0].url, 'https://api.example.test/ex/jira/c1/rest/api/3/user/search?query=a%20b%26c&n=5');
  assert.strictEqual(f.calls[0].init.method, 'GET'); assert.strictEqual(f.calls[0].init.headers.Authorization, 'Bearer t');
  assert.strictEqual(f.calls[1].init.method, 'PUT'); assert.strictEqual(f.calls[1].init.body, JSON.stringify({ fields: {} }));
  assert.strictEqual(f.calls[1].init.headers['Content-Type'], 'application/json');
  assert.deepStrictEqual(logs, []);
});

test('get with refresh false: a 401 is a plain JiraError, with no refresh and no retry', async () => {
  let n = 0; const f = fake([json(401, {})]);
  const h = createHttp({ auth: mkAuth({ onUnauthorized: async () => { n++; return true; } }), fetch: f.fetch });
  await assert.rejects(() => h.get('/rest/agile/1.0/board', { projectKeyOrId: 'DEMO' }, { refresh: false }), (e) => e instanceof JiraError && e.status === 401 && !(e instanceof SignInNeeded));
  assert.strictEqual(f.calls.length, 1); assert.strictEqual(n, 0);
  const ok = fake([json(200, { values: [] })]);
  assert.deepStrictEqual(await createHttp({ auth: mkAuth(), fetch: ok.fetch }).get('/x', { a: 1 }, { refresh: false }), { values: [] });
  assert.ok(ok.calls[0].url.endsWith('/x?a=1'));
});

const WIKI = 'https://example.atlassian.net/wiki';
test('a Confluence 401 after one refresh is ConfluenceUnavailable, not SignInNeeded', async () => {
  const f = fake([json(401, {}), json(401, {})]); let n = 0;
  const h = createHttp({ auth: mkAuth({ onUnauthorized: async () => { n++; return true; } }), fetch: f.fetch, base: () => WIKI, product: 'Confluence', unavailableOn401: true });
  await assert.rejects(() => h.get('/api/v2/spaces'), (e) => e instanceof ConfluenceUnavailable && e.name === 'ConfluenceUnavailable' && e.status === 401 && !(e instanceof SignInNeeded));
  assert.strictEqual(f.calls.length, 2); assert.strictEqual(n, 1);
});
test('unavailableOn401 with onUnauthorized false is ConfluenceUnavailable without a retry', async () => {
  const f = fake([json(401, {})]);
  const h = createHttp({ auth: mkAuth({ onUnauthorized: async () => false }), fetch: f.fetch, unavailableOn401: true });
  await assert.rejects(() => h.get('/x'), ConfluenceUnavailable);
  assert.strictEqual(f.calls.length, 1);
});
test('unavailableOn401: a refresh that works retries once; SignInNeeded from onUnauthorized propagates', async () => {
  const f = fake([json(401, {}), json(200, { ok: 1 })]);
  assert.deepStrictEqual(await createHttp({ auth: mkAuth(), fetch: f.fetch, unavailableOn401: true }).get('/x'), { ok: 1 });
  const boom = () => { throw new SignInNeeded('refreshFailed'); };
  const g = fake([json(401, {})]);
  await assert.rejects(() => createHttp({ auth: mkAuth({ onUnauthorized: boom }), fetch: g.fetch, unavailableOn401: true }).get('/x'), (e) => e instanceof SignInNeeded && e.reason === 'refreshFailed');
});
test('Confluence error bodies become messages', async () => {
  const h = (r) => createHttp({ auth: mkAuth(), fetch: fake([r]).fetch, product: 'Confluence' });
  await assert.rejects(() => h(json(400, { errors: [{ title: 'Bad ADF', detail: 'paragraph' }] })).get('/x'), (e) => e instanceof JiraError && e.status === 400 && e.messages.length === 1 && e.messages[0] === 'Bad ADF: paragraph');
  await assert.rejects(() => h(json(409, { message: 'Version conflict' })).get('/x'), (e) => e.status === 409 && e.messages[0] === 'Version conflict' && e.messages.length === 1);
  await assert.rejects(() => h(json(400, { errors: [{ title: 'Only title' }] })).get('/x'), (e) => e.messages[0] === 'Only title');
});
test('base and product: the wiki base is used and the empty-body message names Confluence', async () => {
  const f = fake([new Response('', { status: 500 })]);
  const h = createHttp({ auth: mkAuth(), fetch: f.fetch, base: () => WIKI, product: 'Confluence' });
  await assert.rejects(() => h.get('/api/v2/spaces', { limit: 1 }), (e) => e instanceof JiraError && e.message === 'Confluence returned 500');
  assert.strictEqual(f.calls[0].url, WIKI + '/api/v2/spaces?limit=1');
});
// Signing in again wouldn't help it, and would sign him out of the sign-in that took its place
test("a refusal that comes once the sign-in was replaced is Replaced; until then it asks for a sign-in, says there is no Confluence, or is a change's 401", async () => {
  const boom = () => { throw new SignInNeeded('refreshFailed'); }, no = async () => false, its401 = (e) => e instanceof JiraError && e.status === 401;
  const get = (h) => h.get('/x'), search = (h) => h.send('POST', '/x', {}, { read: true }), write = (h) => h.send('PUT', '/x', {});
  for (const [ask, auth, until, unavailableOn401 = false] of [
    [get, { onUnauthorized: no }, SignInNeeded], [search, { onUnauthorized: no }, SignInNeeded], [get, { header: boom }, SignInNeeded], [write, { onUnauthorized: boom }, SignInNeeded],
    [write, { onUnauthorized: no }, its401], [write, {}, its401], [write, { onUnauthorized: no }, its401, true],
    [get, { onUnauthorized: boom }, SignInNeeded, true], [get, { onUnauthorized: no }, ConfluenceUnavailable, true]]) {
    let gone = false;
    const http = () => createHttp({ auth: mkAuth(auth), fetch: fake([json(401, {})]).fetch, unavailableOn401, replaced: () => gone });
    await assert.rejects(ask(http()), until);
    const asked = ask(http()); gone = true;
    await assert.rejects(asked, (e) => e instanceof Replaced && !(e instanceof SignInNeeded) && e.name === 'Replaced' && e.message === 'You signed in again meanwhile; try again');
  }
});
test('once the sign-in was replaced, a good answer still comes as it is', async () => {
  const http = createHttp({ auth: mkAuth(), fetch: fake([() => json(200, { ok: 1 })]).fetch, replaced: () => true });
  for (const asked of [http.get('/x'), http.send('PUT', '/x', {})]) assert.deepStrictEqual(await asked, { ok: 1 });
});
test('whatever a read fails with is Replaced once the sign-in was; a change still tells how it ended, since it may have been saved', async () => {
  const get = (h) => h.get('/x'), search = (h) => h.send('POST', '/x', {}, { read: true }), write = (h) => h.send('PUT', '/x', {});
  const hangs = (init) => new Promise((_, no) => init.signal.addEventListener('abort', () => no(Object.assign(new Error('aborted'), { name: 'AbortError' }))));
  const says = (status) => [() => json(status, {}), (e) => e instanceof JiraError && e.status === status];
  for (const [answer, until] of [[new TypeError('fetch failed'), Offline], [hangs, Timeout], says(404), says(500)]) {
    let gone = false;
    const http = () => createHttp({ auth: mkAuth(), fetch: fake([answer]).fetch, timeoutMs: 20, replaced: () => gone });
    for (const ask of [get, search, write]) await assert.rejects(ask(http()), until);
    gone = true;
    for (const ask of [get, search]) await assert.rejects(ask(http()), Replaced);
    await assert.rejects(write(http()), until);
  }
});
// A computer's clock can be minutes off: what is compared with Jira's times goes by Jira's clock, which its answers tell
test("any answer tells the time there, a refusal's and a change's too, from when it was asked for to when it came in", async () => {
  const AHEAD = 5 * 60000, get = (h) => h.get('/x');
  let t = Date.parse('2026-11-10T10:05:00Z');
  const now = () => t, date = (off) => ({ date: new Date(t - off).toUTCString() });
  const takes = (ms, res) => { t += ms; return res; };
  const slowBody = (off) => Object.assign(json(200, {}, date(off)), { text: async () => takes(10000, '{}') });
  for (const [what, ask, off, ...answers] of [
    ['a read', get, AHEAD, () => json(200, {}, date(AHEAD))],
    ['a failed one', get, AHEAD, () => json(500, {}, date(AHEAD))],
    ['a refused one, before its second try', get, AHEAD, () => json(401, {}, date(AHEAD)), new TypeError('fetch failed')],
    ['one that may be refused', (h) => h.get('/x', {}, { refresh: false }), AHEAD, () => json(403, {}, date(AHEAD))],
    ['a change', (h) => h.send('PUT', '/x', {}), AHEAD, () => json(204, null, date(AHEAD))],
    ['one whose body is slow', get, AHEAD, () => slowBody(AHEAD)],
    ['a slow one, on a clock that is right', get, 0, () => takes(20000, json(200, {}, date(0)))],
    ['one with no date', get, 0, () => json(200, {})],
  ]) {
    const clock = createServerClock({ now });
    await ask(createHttp({ auth: mkAuth(), fetch: fake(answers).fetch, now, clock })).catch(() => {});
    assert.strictEqual(new Date(clock.now()).toISOString(), new Date(t - off).toISOString(), what);
  }
});
test("ConfluenceUnavailable's message is the spec's copy", () => {
  assert.strictEqual(new ConfluenceUnavailable().message, "Confluence isn't available with this sign-in");
});

// ---- a file's bytes: the site answers with the address of another host, which has the file and wants no sign-in
const MEDIA = 'https://media.example.net/file/one/binary?token=signed-for-him';
const to = (location, status = 302) => () => new Response(null, { status, headers: location === undefined ? {} : { location } });
const bytes = (b, headers = {}) => () => new Response(Buffer.from(b), { status: 200, headers });
const asked = (f) => f.calls.map(({ url, init }) => [url, init.headers.Authorization, init.redirect]);
const files = (f, o = {}) => createHttp({ auth: mkAuth(), fetch: f.fetch, ...o });
test('a file is read from where the site sends one on to; the sign-in goes to the site alone', async () => {
  const f = fake([to(MEDIA), to('https://cdn.example.net/one.png', 303), bytes([1, 2, 3])]);
  assert.deepStrictEqual(await files(f).file('/content/7/download', { max: 10 }), Buffer.from([1, 2, 3]));
  assert.deepStrictEqual(asked(f), [['https://api.example.test/ex/jira/c1/content/7/download', 'Bearer t', 'manual'], [MEDIA, undefined, 'manual'], ['https://cdn.example.net/one.png', undefined, 'manual']]);
  // the site may give it itself, there or at another address of its own, by its whole address or by its path
  const own = fake([to('/files/7'), to('https://api.example.test/files/8'), bytes([4])]);
  assert.deepStrictEqual(await files(own).file('/x', { max: 10 }), Buffer.from([4]));
  assert.deepStrictEqual(asked(own).slice(1).map((c) => c.slice(0, 2)), [['https://api.example.test/files/7', 'Bearer t'], ['https://api.example.test/files/8', 'Bearer t']]);
  // another host that sends one back to the site doesn't get the sign-in used there
  const back = fake([to(MEDIA), to('https://api.example.test/ex/jira/c1/rest/api/3/myself'), bytes([6])]);
  await files(back).file('/x', { max: 10 });
  assert.deepStrictEqual(asked(back).map((c) => c[1]), ['Bearer t', undefined, undefined]);
  // one with nothing in it
  assert.strictEqual((await files(fake([() => new Response(null, { status: 204 })])).file('/x', { max: 10 })).length, 0);
});
test("a host whose name only begins as the site's does isn't the site, nor is the site's own at another port: no sign-in there", async () => {
  for (const host of ['https://api.example.test.example.net', 'https://api.example.test:8443']) {
    const f = fake([to(`${host}/one.png`), bytes([7])]);
    assert.deepStrictEqual(await files(f).file('/x', { max: 10 }), Buffer.from([7]), host);
    assert.deepStrictEqual(asked(f).map((c) => c[1]), ['Bearer t', undefined], host);
  }
});
test('a file is followed only to a whole https address, five times at most, and no error names the address', async () => {
  for (const [what, ...answers] of [['http', to('http://media.example.net/one')], ['none', to()], ['no address', to('https://')], ['a script', to('javascript:alert(1)')], ['a file here', to('file:///etc/hosts')], ['round and round', to(MEDIA)]]) {
    const f = fake(answers);
    await assert.rejects(files(f).file('/x', { max: 10 }), (e) => e instanceof JiraError && e.message === "Jira didn't say where the file is", what);
    assert.strictEqual(f.calls.length, what === 'round and round' ? 6 : 1, what);
  }
  for (const answer of [json(400, {}), json(403, { message: MEDIA }), json(404, {})]) {
    await assert.rejects(files(fake([to(MEDIA), answer]), { product: 'Confluence' }).file('/x', { max: 10 }), (e) => e instanceof JiraError && e.status === answer.status && e.message === `Confluence returned ${answer.status}`);
  }
});
test("a file's 401 is the site's as with any read: one refresh; another host's isn't about the sign-in", async () => {
  let n = 0; const auth = mkAuth({ header: async () => `Bearer t${n}`, onUnauthorized: async (sent) => { assert.strictEqual(sent, 'Bearer t0'); n++; return true; } });
  const f = fake([json(401, {}), to(MEDIA), bytes([5])]);
  assert.deepStrictEqual(await files(f, { auth }).file('/x', { max: 10 }), Buffer.from([5]));
  assert.deepStrictEqual([n, asked(f).map((c) => c[1])], [1, ['Bearer t0', 'Bearer t1', undefined]]);
  const refused = fake([() => json(401, {})]);
  await assert.rejects(files(refused).file('/x', { max: 10 }), (e) => e instanceof SignInNeeded && e.reason === 'rejected');
  await assert.rejects(files(refused, { unavailableOn401: true }).file('/x', { max: 10 }), ConfluenceUnavailable);
  assert.strictEqual(refused.calls.length, 4, 'each asked twice');
  const over = fake([to(MEDIA), json(401, {})]), never = mkAuth({ onUnauthorized: () => assert.fail('no refresh') });
  await assert.rejects(files(over, { auth: never }).file('/x', { max: 10 }), (e) => e instanceof JiraError && !(e instanceof SignInNeeded) && e.status === 401);
});
test('a file over the most that is asked for is not read, whether its size is said or not', async () => {
  let read = 0, let_go = 0;
  const endless = (headers) => () => new Response(new ReadableStream({ pull(c) { read++; c.enqueue(new Uint8Array(4)); }, cancel() { let_go++; } }, { highWaterMark: 0 }), { status: 200, headers });
  await assert.rejects(files(fake([endless({ 'content-length': '11' })])).file('/x', { max: 10 }), (e) => e instanceof TooBig && e.name === 'TooBig');
  assert.deepStrictEqual([read, let_go], [0, 1], 'by what it says: nothing read, and the connection let go');
  await assert.rejects(files(fake([to(MEDIA), endless({})])).file('/x', { max: 10 }), TooBig);
  assert.deepStrictEqual([read, let_go], [3, 2], 'by what has come: no more read');
  assert.strictEqual((await files(fake([bytes(Array(10).fill(1), { 'content-length': '10' })])).file('/x', { max: 10 })).length, 10, 'as big as may be');
});
test("a file's hosts that can't be reached, or take too long, are Offline and Timeout; one replaced meanwhile is Replaced", async () => {
  const hangs = (init) => new Promise((_, no) => init.signal.addEventListener('abort', () => no(new DOMException('aborted', 'AbortError'))));
  const stalls = (init) => new Response(new ReadableStream({ start(c) { init.signal.addEventListener('abort', () => c.error(new DOMException('aborted', 'AbortError'))); } }));
  for (const before of [[], [to(MEDIA)]]) {
    await assert.rejects(files(fake([...before, new TypeError('fetch failed')])).file('/x', { max: 10 }), Offline);
    for (const slow of [hangs, stalls]) await assert.rejects(files(fake([...before, slow]), { timeoutMs: 20 }).file('/x', { max: 10 }), Timeout);
    await assert.rejects(files(fake([...before, new TypeError('fetch failed')]), { replaced: () => true }).file('/x', { max: 10 }), Replaced);
  }
});
test('where a file is: the address the site sends one on to, not gone to; null where the site gives the file itself', async () => {
  const f = fake([to(MEDIA)]);
  assert.strictEqual(await files(f).fileAt('/content/7'), MEDIA);
  assert.deepStrictEqual(asked(f), [['https://api.example.test/ex/jira/c1/content/7', 'Bearer t', 'manual']]);
  assert.strictEqual(await files(fake([to('/files/7'), to(MEDIA)])).fileAt('/x'), MEDIA, 'by way of another address of its own');
  let let_go = 0;
  assert.strictEqual(await files(fake([() => new Response(new ReadableStream({ cancel() { let_go++; throw new Error('closed already'); } }))])).fileAt('/x'), null);
  assert.strictEqual(let_go, 1, 'the file not read, and what its end says no trouble');
  const again = fake([json(401, {}), to(MEDIA)]);
  assert.strictEqual(await files(again).fileAt('/x'), MEDIA);
  await assert.rejects(files(fake([() => json(401, {})])).fileAt('/x'), SignInNeeded);
  await assert.rejects(files(fake([json(404, {})])).fileAt('/x'), (e) => e.status === 404);
  await assert.rejects(files(fake([json(500, {})]), { replaced: () => true }).fileAt('/x'), Replaced);
});
test("a file's answer tells the time at the site; the other host's doesn't", async () => {
  const t = Date.parse('2026-11-10T10:05:00Z'), at = (ms) => new Date(t - ms).toUTCString();
  const clock = createServerClock({ now: () => t });
  const site = () => new Response(null, { status: 302, headers: { location: MEDIA, date: at(60000) } });
  await files(fake([site, bytes([1], { date: at(900000) })]), { now: () => t, clock }).file('/x', { max: 10 });
  assert.strictEqual(clock.now(), t - 60000);
});
