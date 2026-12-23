'use strict';
const test = require('node:test'); const assert = require('node:assert');
const { createGraph, GraphError, GraphTimeout, Offline, TokenTimeout, NotPosted } = require('../src/graph');
const { createMail, DeltaExpired, DELTA_FIELDS, SENT_FIELDS, THREAD_FIELDS, WELL_KNOWN, ROW_FIELDS } = require('../src/mail');

const tick = () => new Promise((r) => setImmediate(r));
const settle = async () => { for (let i = 0; i < 12; i++) await tick(); };
const deferred = () => { const d = {}; d.p = new Promise((resolve, reject) => Object.assign(d, { resolve, reject })); return d; };
/** The request's timeout, fired by the test: `fire()` is the 30 s running out. */
function handTimers() {
  const t = { fn: null, set: (fn) => { t.fn = fn; return 1; }, clear: () => { t.fn = null; } };
  t.fire = () => { const fn = t.fn; t.fn = null; if (fn) fn(); };
  return t;
}
function tokens() { let n = 1; const t = { refreshed: 0, accessToken: async () => 't' + n, refresh: async () => { t.refreshed++; n++; return 't' + n; } }; return t; }
const json = (status, body, headers) => new Response(body === null ? null : JSON.stringify(body), { status, headers: Object.assign({ 'content-type': 'application/json' }, headers) });
function fakeFetch(answers) {
  const calls = [];
  const f = async (url, init) => { calls.push({ url, init }); const a = answers[Math.min(calls.length - 1, answers.length - 1)]; return typeof a === 'function' ? a(url, init) : a; };
  f.calls = calls; return f;
}
const mailOver = (answers, now) => { const fetch = fakeFetch(answers); return { fetch, mail: createMail({ graph: createGraph({ tokens: tokens(), fetch }), now }) }; };
const urls = (fetch) => fetch.calls.map((c) => decodeURIComponent(c.url));
const B = 'https://graph.microsoft.com/v1.0';

test('every request asks for immutable ids, and text bodies only when asked', async () => {
  const fetch = fakeFetch([() => json(200, { value: [] })]);
  const g = createGraph({ tokens: tokens(), fetch });
  await g.get('/me'); await g.getAll('/x'); await g.post('/y', {}); await g.get('/me', { text: true });
  assert.deepStrictEqual(fetch.calls.map((c) => c.init.headers.Prefer), ['IdType="ImmutableId"', 'IdType="ImmutableId"', 'IdType="ImmutableId"', 'IdType="ImmutableId", outlook.body-content-type="text"']);
});

test('a 401 refreshes once and retries, with the Prefer header again', async () => {
  const tk = tokens();
  const fetch = fakeFetch([json(401, { error: { code: 'InvalidAuthenticationToken' } }), json(200, { ok: 1 })]);
  assert.deepStrictEqual(await createGraph({ tokens: tk, fetch }).get('/me'), { ok: 1 });
  assert.strictEqual(fetch.calls[1].init.headers.Authorization, 'Bearer t2');
  assert.strictEqual(fetch.calls[1].init.headers.Prefer, 'IdType="ImmutableId"');
  const again = fakeFetch([json(401, {})]);
  await assert.rejects(createGraph({ tokens: tokens(), fetch: again }).get('/me'), (e) => e.name === 'GraphError' && e.status === 401);
  assert.strictEqual(again.calls.length, 2);
});

test('a timeout is GraphTimeout, in Microsoft\'s words; a dead network is Offline', async () => {
  const hang = fakeFetch([(url, init) => new Promise((_, reject) => init.signal.addEventListener('abort', () => reject(Object.assign(new Error('aborted'), { name: 'AbortError' }))))]);
  await assert.rejects(createGraph({ tokens: tokens(), fetch: hang, timeoutMs: 20 }).get('/me'), (e) => e instanceof GraphTimeout && e.name === 'GraphTimeout' && e.message === 'Microsoft did not answer in time');
  const down = fakeFetch([() => { throw new TypeError('fetch failed'); }]);
  await assert.rejects(createGraph({ tokens: tokens(), fetch: down }).get('/me'), (e) => e instanceof Offline && e.name === 'Offline');
});

test('the wait for the token is inside the timeout: one that comes too late sends nothing, then or later', async () => {
  const token = deferred(); const timers = handTimers();
  const fetch = fakeFetch([new Response(null, { status: 202 })]);
  const sent = createGraph({ tokens: { accessToken: () => token.p, refresh: async () => 'r' }, fetch, timers }).post('/me/messages/m1/reply', { comment: 'x' });
  await settle();
  timers.fire();                                  // 30 s, and still no token
  await assert.rejects(sent, (e) => e instanceof TokenTimeout && e.name === 'TokenTimeout');
  token.resolve('late'); await settle();          // the token comes after all
  assert.strictEqual(fetch.calls.length, 0, 'nothing was sent');
  // a 401's refresh is inside the second request's timeout the same way: the first POST was refused, the second never goes
  const refresh = deferred(); const t2 = handTimers();
  const f2 = fakeFetch([json(401, {}), new Response(null, { status: 202 })]);
  const again = createGraph({ tokens: { accessToken: async () => 't1', refresh: () => refresh.p }, fetch: f2, timers: t2 }).post('/x', {});
  await settle();
  t2.fire();
  await assert.rejects(again, (e) => e.name === 'TokenTimeout');
  refresh.resolve('t2'); await settle();
  assert.strictEqual(f2.calls.length, 1);
});

test("beforePost runs with the token in hand, just before the POST leaves, and again before a 401's second POST; no sends nothing", async () => {
  const seen = [];
  const tk = { accessToken: async () => { seen.push('token'); return 't1'; }, refresh: async () => { seen.push('refresh'); return 't2'; } };
  const fetch = fakeFetch([() => { seen.push('POST'); return json(401, {}); }, () => { seen.push('POST'); return new Response(null, { status: 202 }); }]);
  assert.strictEqual(await createGraph({ tokens: tk, fetch, timers: handTimers() }).post('/x', {}, { beforePost: () => { seen.push('hook'); return true; } }), null);
  assert.deepStrictEqual(seen, ['token', 'hook', 'POST', 'refresh', 'hook', 'POST']);
  // a hook that says no, before the first POST or before the second: NotPosted, and that POST never leaves
  for (const no of [1, 2]) {
    let n = 0;
    const f = fakeFetch([json(401, {}), new Response(null, { status: 202 })]);
    await assert.rejects(createGraph({ tokens: tokens(), fetch: f, timers: handTimers() }).post('/x', {}, { beforePost: () => ++n !== no }),
      (e) => e instanceof NotPosted && e.name === 'NotPosted');
    assert.strictEqual(f.calls.length, no - 1);
  }
});

test('429 carries retry-after', async () => {
  const fetch = fakeFetch([json(429, { error: { code: 'TooManyRequests' } }, { 'Retry-After': '7' })]);
  await assert.rejects(createGraph({ tokens: tokens(), fetch }).get('/me'), (e) => e instanceof GraphError && e.retryAfterMs === 7000 && e.code === 'TooManyRequests');
});

test('errors from the sign-in pass through unchanged', async () => {
  const signIn = Object.assign(new Error('sign in'), { name: 'SignInNeeded' });
  const mail = createMail({ graph: createGraph({ tokens: { accessToken: async () => { throw signIn; }, refresh: async () => { throw signIn; } }, fetch: fakeFetch([json(200, {})]) }) });
  await assert.rejects(mail.me(), (e) => e === signIn);
  await assert.rejects(mail.inboxDelta({ since: '2026-11-29T12:00:00Z' }), (e) => e === signIn);
});

test('inboxDelta follows every page to its deltaLink, from a time at first', async () => {
  const { fetch, mail } = mailOver([
    json(200, { value: [{ id: 'a' }], '@odata.nextLink': `${B}/me/mailFolders/inbox/messages/delta?$skiptoken=p2` }),
    json(200, { value: [{ id: 'b' }], '@odata.deltaLink': `${B}/me/mailFolders/inbox/messages/delta?$deltatoken=d1` }),
  ]);
  const r = await mail.inboxDelta({ since: '2026-11-29T12:00:00Z' });
  assert.deepStrictEqual(r, { changed: [{ id: 'a' }, { id: 'b' }], removed: [], deltaLink: `${B}/me/mailFolders/inbox/messages/delta?$deltatoken=d1` });
  assert.strictEqual(urls(fetch)[0], `${B}/me/mailFolders/inbox/messages/delta?$filter=receivedDateTime ge 2026-11-29T12:00:00Z&$select=${DELTA_FIELDS}`);
  assert.strictEqual(DELTA_FIELDS, 'id,conversationId,receivedDateTime,from,toRecipients,subject,bodyPreview,webLink');
  assert.strictEqual(fetch.calls[1].url, `${B}/me/mailFolders/inbox/messages/delta?$skiptoken=p2`);
});

test('inboxDelta from a deltaLink gets the link as it is', async () => {
  const link = `${B}/me/mailFolders/inbox/messages/delta?$deltatoken=d1`;
  const { fetch, mail } = mailOver([json(200, { value: [], '@odata.deltaLink': link + 'x' })]);
  assert.strictEqual((await mail.inboxDelta({ deltaLink: link })).deltaLink, link + 'x');
  assert.strictEqual(fetch.calls[0].url, link);
});

test('removed entries come back as ids', async () => {
  const { mail } = mailOver([json(200, { value: [{ id: 'gone', '@removed': { reason: 'deleted' } }, { id: 'kept' }], '@odata.deltaLink': `${B}/d` })]);
  const r = await mail.inboxDelta({ since: '2026-11-29T12:00:00Z' });
  assert.deepStrictEqual([r.removed, r.changed], [['gone'], [{ id: 'kept' }]]);
});

test('a delta link no longer accepted is DeltaExpired', async () => {
  for (const answer of [json(410, { error: { code: 'ResyncRequired' } }), json(400, { error: { code: 'SyncStateNotFound' } })]) {
    const { mail } = mailOver([answer]);
    await assert.rejects(mail.inboxDelta({ deltaLink: `${B}/d` }), (e) => e instanceof DeltaExpired && e.name === 'DeltaExpired');
  }
  const { mail } = mailOver([json(500, { error: { code: 'Boom' } })]);
  await assert.rejects(mail.inboxDelta({ deltaLink: `${B}/d` }), (e) => e.name === 'GraphError' && e.status === 500);
});

test('headers reads internetMessageHeaders of one message', async () => {
  const { fetch, mail } = mailOver([json(200, { internetMessageHeaders: [{ name: 'List-Id', value: 'x' }] }), json(200, { id: 'm' })]);
  assert.deepStrictEqual(await mail.headers('AAMk=/1'), [{ name: 'List-Id', value: 'x' }]);
  assert.strictEqual(fetch.calls[0].url, `${B}/me/messages/AAMk%3D%2F1?$select=internetMessageHeaders`);
  assert.deepStrictEqual(await mail.headers('m'), []);
});

test('message reads one email with its folder, draft flag and headers', async () => {
  const email = { id: 'AAMk=/1', parentFolderId: 'f', isDraft: false, internetMessageHeaders: [] };
  const { fetch, mail } = mailOver([json(200, email)]);
  assert.deepStrictEqual(await mail.message('AAMk=/1'), email);
  assert.strictEqual(fetch.calls[0].url, `${B}/me/messages/AAMk%3D%2F1`
    + '?$select=id,conversationId,receivedDateTime,from,toRecipients,subject,bodyPreview,webLink'
    + ',parentFolderId,isDraft,internetMessageHeaders');
});

test('sentSince reads Sent Items from a time, every page', async () => {
  const { fetch, mail } = mailOver([json(200, { value: [{ id: 's1' }], '@odata.nextLink': `${B}/next` }), json(200, { value: [{ id: 's2' }] })]);
  assert.deepStrictEqual(await mail.sentSince('2026-12-06T09:00:00Z'), [{ id: 's1' }, { id: 's2' }]);
  assert.strictEqual(urls(fetch)[0], `${B}/me/mailFolders/sentitems/messages?$filter=sentDateTime ge 2026-12-06T09:00:00Z&$select=${SENT_FIELDS}`);
  assert.strictEqual(SENT_FIELDS, 'id,conversationId,sentDateTime');
  assert.strictEqual(fetch.calls[1].url, `${B}/next`);
});

test('inboxSince reads the Inbox from a time, 100 to a page, every page, with only what the CC count reads', async () => {
  const { fetch, mail } = mailOver([json(200, { value: [{ id: 'a' }], '@odata.nextLink': `${B}/next` }), json(200, { value: [{ id: 'b' }] })]);
  assert.deepStrictEqual(await mail.inboxSince('2026-12-06T09:00:00.000Z'), [{ id: 'a' }, { id: 'b' }]);
  assert.strictEqual(urls(fetch)[0], `${B}/me/mailFolders/inbox/messages?$filter=receivedDateTime ge 2026-12-06T09:00:00.000Z`
    + '&$select=id,conversationId,receivedDateTime,from,toRecipients,ccRecipients&$top=100');
  assert.strictEqual(fetch.calls[1].url, `${B}/next`);
});

/** A fake mailbox's answers by URL: Deleted Items `del` (with `del-sub` inside), Junk Email `junk`, Drafts `drafts`. */
function mailbox(pages, { kinds = {}, onKinds } = {}) {
  let n = 0;
  return (url) => {
    const u = decodeURIComponent(url);
    if (/\/mailFolders\/(deleteditems|junkemail|drafts)\?/.test(u)) {
      if (onKinds) onKinds(u);
      const name = u.match(/mailFolders\/(\w+)\?/)[1];
      return kinds[name] === null ? json(404, { error: { code: 'ErrorItemNotFound' } }) : json(200, kinds[name] || { id: { deleteditems: 'del', junkemail: 'junk', drafts: 'drafts' }[name], childFolderCount: name === 'deleteditems' ? 1 : 0 });
    }
    if (/\/mailFolders\/del\/childFolders/.test(u)) return json(200, { value: [{ id: 'del-sub', displayName: 'Old', childFolderCount: 0 }] });
    if (/\/mailFolders\/junk\/childFolders/.test(u)) return json(200, { value: [] });
    return json(200, pages[n++]);
  };
}
const emails = (from, count, folder) => Array.from({ length: count }, (_, i) => ({ id: 'm' + (from + i), receivedDateTime: new Date(Date.UTC(2026, 0, 1) + (from + i) * 60000).toISOString(), parentFolderId: folder || 'INB' }));

test('the folders: the top level with their names and how many folders each holds, every page', async () => {
  const { fetch, mail } = mailOver([
    json(200, { value: [{ id: 'f1', displayName: 'Inbox' }], '@odata.nextLink': `${B}/more` }),
    json(200, { value: [{ id: 'f2', displayName: 'Projects', childFolderCount: 2 }] }),
  ]);
  assert.deepStrictEqual(await mail.topFolders(), [{ id: 'f1', name: 'Inbox', childCount: 0 }, { id: 'f2', name: 'Projects', childCount: 2 }]);
  assert.ok(urls(fetch)[0].endsWith('/me/mailFolders?$select=id,displayName,childFolderCount&$top=100'));
});

test("a folder's own folders", async () => {
  const { fetch, mail } = mailOver([json(200, { value: [{ id: 'g1', displayName: 'Q4', childFolderCount: 1 }] })]);
  assert.deepStrictEqual(await mail.childFolders('f2'), [{ id: 'g1', name: 'Q4', childCount: 1 }]);
  assert.ok(urls(fetch)[0].endsWith('/me/mailFolders/f2/childFolders?$select=id,displayName,childFolderCount&$top=100'));
});

test("a folder's name", async () => {
  const { fetch, mail } = mailOver([json(200, { displayName: 'Projects' })]);
  assert.strictEqual(await mail.folderName('f2'), 'Projects');
  assert.ok(urls(fetch)[0].endsWith('/me/mailFolders/f2?$select=displayName'));
});

test("Outlook's folders by their names, once for the sign-in; one he hasn't got is left out", async () => {
  const { fetch, mail } = mailOver([(url) => /\/archive\?/.test(url) ? json(404, { error: { code: 'ErrorItemNotFound' } }) : json(200, { id: 'id-' + url.match(/mailFolders\/(\w+)\?/)[1] })]);
  const w = await mail.wellKnown();
  assert.deepStrictEqual(WELL_KNOWN, ['inbox', 'sentitems', 'drafts', 'archive', 'deleteditems', 'junkemail']);
  assert.deepStrictEqual(Object.keys(w), ['inbox', 'sentitems', 'drafts', 'deleteditems', 'junkemail']);
  assert.strictEqual(w.inbox, 'id-inbox');
  assert.ok(urls(fetch).includes(`${B}/me/mailFolders/inbox?$select=id`));
  const n = fetch.calls.length;
  await mail.wellKnown();
  assert.strictEqual(fetch.calls.length, n, 'a second call makes no request');
});

test('wellKnown that fails is tried again by the next call', async () => {
  let fail = true;
  const { mail } = mailOver([() => fail ? json(500, { error: { code: 'x' } }) : json(200, { id: 'i' })]);
  await assert.rejects(mail.wellKnown(), (e) => e.name === 'GraphError');
  fail = false;
  assert.strictEqual((await mail.wellKnown()).inbox, 'i');
});

test("a folder's page: newest first, 50 at a time, then on by its next link", async () => {
  const link = `${B}/me/mailFolders/f1/messages?$skiptoken=abc`;
  const { fetch, mail } = mailOver([json(200, { value: [{ id: 'a' }], '@odata.nextLink': link }), json(200, { value: [{ id: 'b' }] })]);
  const first = await mail.folderPage('f1');
  assert.deepStrictEqual(first, { messages: [{ id: 'a' }], next: link });
  assert.ok(urls(fetch)[0].includes(`/me/mailFolders/f1/messages?$select=${ROW_FIELDS}&$orderby=receivedDateTime desc&$top=50`));
  assert.deepStrictEqual(await mail.folderPage('f1', first.next), { messages: [{ id: 'b' }], next: null });
  assert.strictEqual(fetch.calls[1].url, link);
  assert.strictEqual(ROW_FIELDS, DELTA_FIELDS + ',sentDateTime,parentFolderId,isDraft');
});

test("the Inbox's Focused or Other page: Outlook's sorting as a filter, after the always-true date Microsoft asks for",
  async () => {
    const { fetch, mail } = mailOver([() => json(200, { value: [{ id: 'a' }] })]);
    assert.deepStrictEqual(await mail.folderPage('in1', null, 'focused'), { messages: [{ id: 'a' }], next: null });
    await mail.folderPage('in1', null, 'other');
    const head = `${B}/me/mailFolders/in1/messages?$filter=receivedDateTime ge 1900-01-01T00:00:00Z and`;
    const rest = `&$select=${ROW_FIELDS}&$orderby=receivedDateTime desc&$top=50`;
    assert.deepStrictEqual(urls(fetch), [
      `${head} inferenceClassification eq 'focused'${rest}`,
      `${head} inferenceClassification eq 'other'${rest}`,
    ]);
  });

test('a search: the words in quotes, a quote of his own escaped, & and # encoded', async () => {
  const { fetch, mail } = mailOver([json(200, { value: [{ id: 'a' }] })]);
  assert.deepStrictEqual(await mail.searchPage('budget "Q4" & #2'), { messages: [{ id: 'a' }], next: null });
  assert.ok(fetch.calls[0].url.includes('$search=%22budget%20%5C%22Q4%5C%22%20%26%20%232%22'), fetch.calls[0].url);
  assert.ok(urls(fetch)[0].includes(`&$select=${ROW_FIELDS}&$top=50`));
});

test("a thread: its newest 300 emails but Drafts, oldest first, deleted and junk ones marked, older ones said", async () => {
  // newest first: page 1 is ids 304..205 (one of them a draft, one in del-sub, one in junk), then 100, 100 and 5 more
  const page = (hi, count) => emails(hi - count + 1, count).reverse();
  const p1 = page(304, 100); p1[3].parentFolderId = 'drafts'; p1[5].parentFolderId = 'del-sub'; p1[7].parentFolderId = 'junk';
  const { fetch, mail } = mailOver([mailbox([
    { value: p1, '@odata.nextLink': `${B}/p2` }, { value: page(204, 100), '@odata.nextLink': `${B}/p3` },
    { value: page(104, 100), '@odata.nextLink': `${B}/p4` }, { value: page(4, 5) },
  ])]);
  const { messages, older } = await mail.threadOf("conv'1");
  assert.strictEqual(messages.length, 300);
  assert.strictEqual(older, true);
  assert.ok(messages.every((m) => m.parentFolderId !== 'drafts'));
  assert.deepStrictEqual(messages.map((m) => m.receivedDateTime), messages.map((m) => m.receivedDateTime).sort());
  assert.strictEqual(messages.find((m) => m.parentFolderId === 'del-sub').folder, 'deleted');
  assert.strictEqual(messages.find((m) => m.parentFolderId === 'junk').folder, 'junk');
  assert.strictEqual(messages.filter((m) => 'folder' in m).length, 2);
  const first = urls(fetch).find((u) => u.includes('/me/messages?'));
  // a quote in the conversation id is doubled, inside the quotes of the filter
  const filter = "$filter=receivedDateTime ge 1900-01-01T00:00:00Z and conversationId eq 'conv''1'";
  assert.ok(first.includes(filter + '&$orderby=receivedDateTime desc'), first);
  assert.ok(first.includes('&$top=100'));
  assert.ok(first.includes(`$select=${THREAD_FIELDS}&$expand=attachments($select=name,size,isInline)`));
  // every page of the thread asks for bodies as text, which the look for an unclear reply compares; the folders'
  // reads don't
  const [pages, folders] = [false, true].map((f) => fetch.calls.filter((c) => c.url.includes('/mailFolders/') === f));
  assert.deepStrictEqual(pages.map((c) => c.url.replace(B, '')).slice(1), ['/p2', '/p3', '/p4']);
  assert.ok(pages.every((c) => c.init.headers.Prefer === 'IdType="ImmutableId", outlook.body-content-type="text"'));
  assert.ok(folders.length > 0 && folders.every((c) => c.init.headers.Prefer === 'IdType="ImmutableId"'));
});

test('a thread stops paging once it knows whether one more exists', async () => {
  const page = (hi, count) => emails(hi - count + 1, count).reverse();
  const { fetch, mail } = mailOver([mailbox([
    { value: page(400, 100), '@odata.nextLink': `${B}/p2` }, { value: page(300, 100), '@odata.nextLink': `${B}/p3` },
    { value: page(200, 100), '@odata.nextLink': `${B}/p4` }, { value: page(100, 100), '@odata.nextLink': `${B}/p5` },
  ])]);
  const r = await mail.threadOf('c');
  assert.strictEqual(r.messages.length, 300);
  assert.strictEqual(r.older, true);
  assert.ok(!urls(fetch).includes(`${B}/p5`), 'the fifth page is not read');
  assert.ok(urls(fetch).includes(`${B}/p4`));
});

test('a thread of exactly 300 outside Drafts has no older ones, however many drafts follow', async () => {
  const body = emails(0, 300); const drafts = emails(300, 2, 'drafts');
  const { mail } = mailOver([mailbox([{ value: body.slice(100).reverse(), '@odata.nextLink': `${B}/p2` }, { value: body.slice(0, 100).reverse().concat(drafts) }])]);
  const r = await mail.threadOf('c');
  assert.strictEqual(r.messages.length, 300);
  assert.strictEqual(r.older, false);
});

test('a thread of a few emails says nothing of older ones', async () => {
  const { mail } = mailOver([mailbox([{ value: emails(0, 3) }])]);
  const r = await mail.threadOf('c');
  assert.strictEqual(r.older, false);
  assert.strictEqual(r.messages.length, 3);
});

test('with no Drafts or Junk Email, nothing is left out for them; a failure to read the folders rejects the thread, and is tried again', async () => {
  const { mail } = mailOver([mailbox([{ value: emails(0, 2) }], { kinds: { drafts: null, junkemail: null } })]);
  assert.strictEqual((await mail.threadOf('c')).messages.length, 2);
  let fail = true;
  const { mail: m2 } = mailOver([(url) => /junkemail/.test(url) && fail ? json(500, { error: { code: 'x' } }) : mailbox([{ value: emails(0, 1) }])(url)]);
  await assert.rejects(m2.threadOf('c'), (e) => e.name === 'GraphError');
  fail = false;
  assert.strictEqual((await m2.threadOf('c')).messages.length, 1);
});

test('the folders inside Deleted Items and Junk Email are read again after two minutes, not before', async () => {
  let t = 1000000; let reads = 0;
  const { mail } = mailOver([mailbox([{ value: [] }, { value: [] }, { value: [] }], { onKinds: (u) => { if (/deleteditems/.test(u)) reads++; } })], () => t);
  await mail.threadOf('c');
  t += 119000; await mail.threadOf('c');
  assert.strictEqual(reads, 1);
  t += 1000; await mail.threadOf('c');
  assert.strictEqual(reads, 2);
});

/** A fetch that answers a moment after each request, counting the requests in flight: `most` is the most at once. */
function countingFetch(answer) {
  const f = async (url) => {
    f.calls.push({ url });
    f.most = Math.max(f.most, ++f.inFlight);
    try { await tick(); return answer(decodeURIComponent(url)); } finally { f.inFlight--; }
  };
  return Object.assign(f, { calls: [], inFlight: 0, most: 0 });
}
/** Answers for a mailbox whose Deleted Items holds two folders, each holding one, and whose Junk Email holds one; a
 *  thread has one email in each of the innermost. Outlook's folders answer by their names, `del` and `junk` aside. */
function deepMailbox(u) {
  const inside = { del: ['del-a', 'del-b'], 'del-a': ['del-a1'], 'del-b': ['del-b1'], junk: ['junk-a'] };
  const count = (id) => (inside[id] || []).length;
  const named = u.match(/\/mailFolders\/(\w+)\?\$select=id(,childFolderCount)?$/);
  if (named) {
    const id = { deleteditems: 'del', junkemail: 'junk' }[named[1]] || named[1];
    return json(200, { id, childFolderCount: count(id) });
  }
  const sub = u.match(/\/mailFolders\/([\w-]+)\/childFolders\?/);
  const folder = (id) => ({ id, displayName: id, childFolderCount: count(id) });
  if (sub) return json(200, { value: (inside[sub[1]] || []).map(folder) });
  return json(200, { value: [{ id: 'm1', receivedDateTime: '2026-12-02T10:00:00Z', parentFolderId: 'junk-a' },
    { id: 'm2', receivedDateTime: '2026-12-01T10:00:00Z', parentFolderId: 'del-b1' },
    { id: 'm3', receivedDateTime: '2026-11-30T10:00:00Z', parentFolderId: 'del-a1' }] });
}

test("Outlook's six are read one after another, in their order", async () => {
  const fetch = countingFetch(deepMailbox);
  await createMail({ graph: createGraph({ tokens: tokens(), fetch }) }).wellKnown();
  assert.deepStrictEqual(urls(fetch), WELL_KNOWN.map((name) => `${B}/me/mailFolders/${name}?$select=id`));
  assert.strictEqual(fetch.most, 1, 'no request starts before the one before it has ended');
});

test("the folders that mark a thread's deleted and junk emails are read one after another, at any depth", async () => {
  const fetch = countingFetch(deepMailbox);
  const { messages } = await createMail({ graph: createGraph({ tokens: tokens(), fetch }) }).threadOf('c');
  assert.deepStrictEqual(messages.map((m) => [m.id, m.folder]), [['m3', 'deleted'], ['m2', 'deleted'], ['m1', 'junk']]);
  assert.strictEqual(fetch.most, 1, 'no request starts before the one before it has ended');
});

test("a thread's attachments leave out the inline ones, the pictures in a message's body; the others are listed", async () => {
  const { mail } = mailOver([mailbox([{ value: [{
    id: 'm1', receivedDateTime: '2026-12-01T10:00:00Z', parentFolderId: 'INB',
    attachments: [{ name: 'logo.png', size: 2000, isInline: true }, { name: 'Acme order.pdf', size: 90000, isInline: false }],
  }, { id: 'm2', receivedDateTime: '2026-12-02T10:00:00Z', parentFolderId: 'INB' }] }])]);
  const { messages: [m1, m2] } = await mail.threadOf('c1');
  assert.deepStrictEqual(m1.attachments.map((a) => a.name), ['Acme order.pdf']);
  assert.strictEqual(m2.attachments, undefined, 'a message without attachments is left as it is');
});

test("a thread's HTML: its newest 100 emails' own part, by id, 25 to a page, as Outlook keeps it rather than as text", async () => {
  const page = (hi, count) => emails(hi - count + 1, count).reverse().map((m) => ({ id: m.id, uniqueBody: { contentType: 'html', content: `<p>${m.id}</p>` } }));
  const p1 = page(130, 25); p1[1].uniqueBody = { contentType: 'text', content: 'plain' }; p1[2].uniqueBody = null;
  const { fetch, mail } = mailOver([mailbox([
    { value: p1, '@odata.nextLink': `${B}/h2` }, { value: page(105, 25), '@odata.nextLink': `${B}/h3` },
    { value: page(80, 25), '@odata.nextLink': `${B}/h4` }, { value: page(55, 25), '@odata.nextLink': `${B}/h5` },
  ])]);
  const html = await mail.htmlOf("conv'1");
  assert.strictEqual(html.get('m130'), '<p>m130</p>');
  assert.strictEqual(html.get('m31'), '<p>m31</p>');
  assert.deepStrictEqual([html.has('m129'), html.has('m128')], [false, false], 'a body that is text, or none, is no HTML');
  assert.strictEqual(html.size, 98);
  assert.deepStrictEqual(urls(fetch).slice(1), [`${B}/h2`, `${B}/h3`, `${B}/h4`], 'the fifth page is not read');
  const filter = "$filter=receivedDateTime ge 1900-01-01T00:00:00Z and conversationId eq 'conv''1'";
  assert.ok(urls(fetch)[0].endsWith(`/me/messages?${filter}&$orderby=receivedDateTime desc&$select=id,uniqueBody&$top=25`), urls(fetch)[0]);
  assert.ok(fetch.calls.every((c) => c.init.headers.Prefer === 'IdType="ImmutableId"'), 'HTML, as Outlook keeps it: no text asked for');
});

test("a thread's HTML for the emails it wants: its pages read only until each has been, the cap of 100 still holding", async () => {
  const page = (hi, count) => emails(hi - count + 1, count).reverse().map((m) => ({ id: m.id, uniqueBody: { contentType: 'html', content: `<p>${m.id}</p>` } }));
  const pages = () => [{ value: page(130, 25), '@odata.nextLink': `${B}/h2` }, { value: page(105, 25), '@odata.nextLink': `${B}/h3` },
    { value: page(80, 25), '@odata.nextLink': `${B}/h4` }, { value: page(55, 25), '@odata.nextLink': `${B}/h5` }, { value: page(30, 25) }];
  const read = async (want) => {
    const { fetch, mail } = mailOver([mailbox(pages())]);
    const html = await mail.htmlOf('c1', { want: new Set(want) });
    return { pages: fetch.calls.length, size: html.size };
  };
  assert.deepStrictEqual(await read(['m129']), { pages: 1, size: 25 });
  assert.deepStrictEqual(await read(['m129', 'm100']), { pages: 2, size: 50 }, 'until each has been read');
  assert.deepStrictEqual(await read(['m1']), { pages: 4, size: 100 }, 'one never found: no further than the newest 100');
});

// an email's attachments as Graph lists them, and each as it reads it: a file's bytes, an email sent with it none
const PNG_BYTES = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3]);
const FILE = '#microsoft.graph.fileAttachment', ITEM = '#microsoft.graph.itemAttachment';
function attachmentsFetch(list, cids) {
  return countingFetch((u) => {
    if (/\/attachments\?/.test(u)) return json(200, { value: list });
    const id = u.match(/attachments\/(\w+)$/)[1];
    const a = list.find((x) => x.id === id);
    if (a['@odata.type'] === ITEM) return json(200, { '@odata.type': ITEM, id });
    return json(200, { '@odata.type': FILE, id, contentId: cids[id] || `${id}@x`, contentBytes: PNG_BYTES.toString('base64') });
  });
}
const ATTACHED = [
  { '@odata.type': FILE, id: 'a1', isInline: true, size: 500, contentType: 'image/png' },
  { '@odata.type': FILE, id: 'a2', isInline: false, size: 900, contentType: 'application/pdf' },
  { '@odata.type': FILE, id: 'a3', isInline: true, size: 3 * 1024 * 1024 + 1, contentType: 'image/png' },
  { '@odata.type': FILE, id: 'a4', isInline: true, size: 800, contentType: 'image/png' },
  { '@odata.type': ITEM, id: 'a5', isInline: true, size: 100, contentType: 'message/rfc822' },
  { '@odata.type': FILE, id: 'a6', isInline: false, size: 100, contentType: 'image/png' },
  { '@odata.type': FILE, id: 'a7', isInline: true, size: 100, contentType: 'image/gif' },
  { '@odata.type': FILE, id: 'a8', isInline: false, size: 100, contentType: 'image/jpeg' },
];
const LIST = `${B}/me/messages/m/1/attachments?$select=id,isInline,size,contentType`;
const READ = (...ids) => ids.map((a) => `${B}/me/messages/m/1/attachments/${a}`);

test("the pictures sent with an email that its HTML shows: inline ones first, then its other pictures, one after another until all are found", async () => {
  const fetch = attachmentsFetch(ATTACHED, { a1: '<Ana@Teams>', a6: 'photo@x' });
  const mail = createMail({ graph: createGraph({ tokens: tokens(), fetch }) });
  const got = await mail.inlinePictures('m/1', { want: new Set(['ana@teams', 'photo@x']) });
  assert.deepStrictEqual(got.map((p) => [p.contentId, p.bytes.equals(PNG_BYTES)]), [['Ana@Teams', true], ['photo@x', true]], 'by Content-ID, in any case');
  assert.deepStrictEqual(urls(fetch), [LIST, ...READ('a1', 'a4', 'a7', 'a6')],
    'the inline ones, but the big one and the email sent with it; then a picture not marked inline; all found, no more');
  assert.strictEqual(fetch.most, 1, 'no request starts before the one before it has ended');
});

test("an email's pictures not marked inline are read smallest first, 5 MB of them at most: a missing picture isn't looked for in every photo", async () => {
  // a reply from a phone: photos sent with it, and a signature picture that isn't
  const photos = [
    { '@odata.type': FILE, id: 'p1', isInline: false, size: 2500000, contentType: 'image/jpeg' },
    { '@odata.type': FILE, id: 'p2', isInline: false, size: 2000000, contentType: 'image/jpeg' },
    { '@odata.type': FILE, id: 'p3', isInline: false, size: 3000000, contentType: 'image/jpeg' },
    { '@odata.type': FILE, id: 'p4', isInline: false, size: 40000, contentType: 'image/png' },
    { '@odata.type': FILE, id: 'p5', isInline: false, size: 2900000, contentType: 'image/jpeg' },
  ];
  const fetch = attachmentsFetch(photos, {});
  const mail = createMail({ graph: createGraph({ tokens: tokens(), fetch }) });
  assert.deepStrictEqual(await mail.inlinePictures('m/1', { want: new Set(['signature@x']) }), []);
  assert.deepStrictEqual(urls(fetch), [LIST, ...READ('p4', 'p2', 'p1')], 'smallest first, until the next would pass 5 MB');
});

test("an email's pictures: so many read at most; none read when its HTML shows none", async () => {
  const fetch = attachmentsFetch(ATTACHED, { a8: 'late@x' });
  const mail = createMail({ graph: createGraph({ tokens: tokens(), fetch }) });
  assert.deepStrictEqual(await mail.inlinePictures('m/1', { want: new Set(['late@x']), most: 3 }), []);
  assert.deepStrictEqual(urls(fetch), [LIST, ...READ('a1', 'a4', 'a7')], 'three at most');
  fetch.calls.length = 0;
  assert.deepStrictEqual(await mail.inlinePictures('m/1', { want: new Set() }), []);
  assert.deepStrictEqual(await mail.inlinePictures('m/1'), []);
  assert.strictEqual(fetch.calls.length, 0);
});

test('reply posts the HTML as the comment of replyAll or reply', async () => {
  const { fetch, mail } = mailOver([new Response(null, { status: 202 })]);
  assert.strictEqual(await mail.reply('m/1', { all: true, html: '<p>Hi</p>' }), undefined);
  await mail.reply('m1', { all: false, html: '<p>Hi</p>' });
  assert.deepStrictEqual(fetch.calls.map((c) => [c.init.method, c.url, c.init.body]), [
    ['POST', `${B}/me/messages/m%2F1/replyAll`, '{"comment":"<p>Hi</p>"}'],
    ['POST', `${B}/me/messages/m1/reply`, '{"comment":"<p>Hi</p>"}'],
  ]);
  // its beforePost reaches the request: no, and nothing is posted
  await assert.rejects(mail.reply('m1', { all: true, html: '<p>Hi</p>', beforePost: () => false }), (e) => e.name === 'NotPosted');
  assert.strictEqual(fetch.calls.length, 2);
});

test('me() gives his addresses from mail, userPrincipalName and smtp proxyAddresses', async () => {
  const { fetch, mail } = mailOver([json(200, { mail: 'Sean@example.com', userPrincipalName: 'sean@example.com', proxyAddresses: ['SMTP:Sean@example.com', 'smtp:sean.a@example.com', 'X500:/o=x'] }), json(200, { mail: null, userPrincipalName: 'a@example.com' })]);
  assert.deepStrictEqual(await mail.me(), ['sean@example.com', 'sean.a@example.com']);
  assert.strictEqual(urls(fetch)[0], `${B}/me?$select=mail,userPrincipalName,proxyAddresses,displayName`);
  assert.deepStrictEqual(await mail.me(), ['a@example.com']);
});

test('whoAmI() gives his name and his addresses from one /me; no name, an empty one', async () => {
  const { fetch, mail } = mailOver([json(200, { displayName: ' Sean Ahn ', mail: 'Sean@example.com', userPrincipalName: 'sean@example.com' }), json(200, { displayName: null, mail: 'a@example.com' })]);
  assert.deepStrictEqual(await mail.whoAmI(), { name: 'Sean Ahn', addresses: ['sean@example.com'] });
  assert.deepStrictEqual(urls(fetch), [`${B}/me?$select=mail,userPrincipalName,proxyAddresses,displayName`]);
  assert.deepStrictEqual(await mail.whoAmI(), { name: '', addresses: ['a@example.com'] });
});
