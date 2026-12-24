'use strict';
const test = require('node:test'); const assert = require('node:assert');
const { createSender } = require('../src/sender');
const { GraphError, GraphTimeout } = require('../src/graph');
const { Offline } = require('../src/tokenStore');
const { textToHtml } = require('../src/html');

const NOW = Date.parse('2026-11-18T16:00:00Z');
const own = (id, at, html) => ({ id, createdDateTime: new Date(at).toISOString(), from: { user: { id: 'me' } }, body: { content: html } });
function fakeApi(o) {
  const calls = [];
  const rec = (name, fn) => async (...a) => { calls.push([name, ...a.slice(1)]); return fn(...a); };
  return {
    calls,
    sendChatMessage: rec('sendChatMessage', o.send || (async () => ({ id: 'n' }))),
    postChannelMessage: rec('postChannelMessage', o.send || (async () => ({ id: 'n' }))),
    replyWithQuote: rec('replyWithQuote', o.send || (async () => ({ id: 'n' }))),
    softDelete: rec('softDelete', o.softDelete || (async () => null)),
    replyToPost: rec('replyToPost', o.send || (async () => ({ id: 'n' }))),
    chatMessages: rec('chatMessages', o.list || (async () => ({ messages: [] }))),
    channelMessages: rec('channelMessages', o.list || (async () => ({ posts: [] }))),
    postReplies: rec('postReplies', o.replies || (async () => [])),
  };
}
const sender = (api, slept) => createSender({ api, g: {}, meId: 'me', tenantId: 'tid', now: () => NOW, sleep: async (ms) => { if (slept) slept.push(ms); } });
const CHAT = { kind: 'chat', chatId: 'c1' };

test('sent', async () => {
  const api = fakeApi({ send: async () => ({ id: 'n1' }) });
  assert.deepStrictEqual(await sender(api).send(CHAT, 'a < b\nc'), { ok: true, message: { id: 'n1' } });
  assert.deepStrictEqual(api.calls, [['sendChatMessage', 'c1', 'a &lt; b<br>c']]);
});

test('targets', async () => {
  const api = fakeApi({});
  await sender(api).send({ kind: 'post', teamId: 'T', channelId: 'C' }, 'p');
  await sender(api).send({ kind: 'reply', teamId: 'T', channelId: 'C', postId: 'P' }, 'r');
  assert.deepStrictEqual(api.calls, [['postChannelMessage', 'T', 'C', 'p'], ['replyToPost', 'T', 'C', 'P', 'r']]);
});

test('429 resends once', async () => {
  let n = 0; const slept = [];
  const api = fakeApi({ send: async () => { if (n++ === 0) throw new GraphError(429, 'x', 'slow', 7000); return { id: 'n2' }; } });
  assert.deepStrictEqual(await sender(api, slept).send(CHAT, 'hi'), { ok: true, message: { id: 'n2' } });
  assert.deepStrictEqual(slept, [7000]);
  const twice = fakeApi({ send: async () => { throw new GraphError(429, 'x', 'slow', null); } });
  const r = await sender(twice, slept).send(CHAT, 'hi');
  assert.strictEqual(r.ok, false); assert.strictEqual(r.retryable, true);
  assert.deepStrictEqual(slept, [7000, 5000]);
  assert.strictEqual(twice.calls.length, 2);
});

test("asked to wait for more than a minute, a message isn't left pending: not sent, when to try again, and Retry", async () => {
  const says = (minutes) => ({ ok: false, error: `Not sent: Microsoft is busy. Try again in ${minutes} minutes.`, retryable: true, forbidden: false, refused: 429 });
  for (const [ms, minutes] of [[60001, 2], [120000, 2], [290000, 5]]) {
    const slept = [];
    const api = fakeApi({ send: async () => { throw new GraphError(429, 'x', 'slow', ms); } });
    assert.deepStrictEqual(await sender(api, slept).send(CHAT, 'hi'), says(minutes), `${ms} ms`);
    assert.deepStrictEqual([slept, api.calls.length], [[], 1], 'nothing waited, nothing posted again');
  }
  // a minute is waited out; when the second answer asks for longer, it says so
  let n = 0; const slept = [];
  const again = fakeApi({ send: async () => { throw new GraphError(429, 'x', 'slow', n++ === 0 ? 60000 : 180000); } });
  assert.deepStrictEqual(await sender(again, slept).send(CHAT, 'hi'), says(3));
  assert.deepStrictEqual([slept, again.calls.length], [[60000], 2]);
});

test('asked to wait for more than a minute, a message that may have gone out says so, not that it was not sent', async () => {
  const slow = (status, ms) => new GraphError(status, 'x', 'slow', ms), long = 290000;
  const send = (opts, ...answers) => { const api = fakeApi({ send: async () => { throw answers.shift(); } }); return sender(api).send(CHAT, 'hi', opts); };
  const maybe = { ok: false, error: 'May not have gone out: Microsoft is busy. Try again in 5 minutes.', retryable: true, forbidden: false };
  // a 503 isn't a sure refusal, whatever the next answer is
  assert.deepStrictEqual(await send({}, slow(503, long)), maybe);
  assert.deepStrictEqual(await send({}, slow(503, 1000), slow(429, long)), maybe);
  // a Retry that didn't find the first try: Teams may show it late
  assert.deepStrictEqual(await send({ since: NOW - 61000 }, slow(429, long)), maybe);
  const refused = { ...maybe, error: 'Not sent: Microsoft is busy. Try again in 5 minutes.', refused: 429 };
  assert.deepStrictEqual(await send({ since: NOW - 61000, refused: 429 }, slow(429, long)), refused, 'one that was refused each time');
});

test('403 is forbidden', async () => {
  const api = fakeApi({ send: async () => { throw new GraphError(403, 'Forbidden', 'no', null); } });
  const r = await sender(api).send({ kind: 'post', teamId: 'T', channelId: 'C' }, 'x');
  assert.deepStrictEqual([r.ok, r.forbidden, r.retryable, r.error], [false, true, true, 'no'], "in Teams' own words");
});

test('timeout then found: no resend', async () => {
  const api = fakeApi({ send: async () => { throw new GraphTimeout(); }, list: async () => ({ messages: [own('other', NOW + 1000, 'different'), own('found', NOW + 2000, 'hello  <b>there</b>')] }) });
  assert.deepStrictEqual(await sender(api).send(CHAT, 'hello there'), { ok: true, message: own('found', NOW + 2000, 'hello  <b>there</b>') });
  assert.deepStrictEqual(api.calls.map((c) => c[0]), ['sendChatMessage', 'chatMessages']);
  assert.deepStrictEqual(api.calls[1], ['chatMessages', 'c1', { top: 20 }]);
});

test('offline reply: checks the post replies', async () => {
  const api = fakeApi({ send: async () => { throw new Offline(); }, replies: async () => [own('r9', NOW, 'yes')] });
  const r = await sender(api).send({ kind: 'reply', teamId: 'T', channelId: 'C', postId: 'P' }, 'yes');
  assert.strictEqual(r.ok, true);
  assert.deepStrictEqual(api.calls[1], ['postReplies', 'T', 'C', 'P', { top: 20 }]);
});

test('timeout then not found offers retry', async () => {
  const api = fakeApi({ send: async () => { throw new GraphTimeout(); } });
  const r = await sender(api).send(CHAT, 'x');
  assert.deepStrictEqual([r.ok, r.error, r.retryable, r.forbidden], [false, 'Not sent (no answer from Teams)', true, false]);
  const broken = fakeApi({ send: async () => { throw new GraphTimeout(); }, list: async () => { throw new Offline(); } });
  assert.strictEqual((await sender(broken).send(CHAT, 'x')).ok, false);
});

test('an old identical message does not count', async () => {
  const api = fakeApi({ send: async () => { throw new GraphTimeout(); }, list: async () => ({ messages: [own('old', NOW - 600000, 'x')] }) });
  assert.strictEqual((await sender(api).send(CHAT, 'x')).ok, false);
  const someoneElse = fakeApi({ send: async () => { throw new GraphTimeout(); }, list: async () => ({ messages: [Object.assign(own('o', NOW, 'x'), { from: { user: { id: 'bob' } } })] }) });
  assert.strictEqual((await sender(someoneElse).send(CHAT, 'x')).ok, false);
});

test('a 500 is an unknown outcome: checked before Retry', async () => {
  const api = fakeApi({ send: async () => { throw new GraphError(500, 'x', 'oops', null); }, list: async () => ({ messages: [own('f', NOW, 'x')] }) });
  assert.strictEqual((await sender(api).send(CHAT, 'x')).ok, true);
  assert.strictEqual(api.calls.filter((c) => c[0] === 'sendChatMessage').length, 1);
});

// ---- a manual Retry (final review): look for the earlier attempt first
test('a retry first looks for the earlier attempt', async () => {
  const api = fakeApi({ list: async () => ({ messages: [own('earlier', NOW - 60000, 'hi')] }) });
  const r = await sender(api).send(CHAT, 'hi', { since: NOW - 61000 });
  assert.deepStrictEqual([r.ok, r.message.id], [true, 'earlier']);
  assert.deepStrictEqual(api.calls.map((c) => c[0]), ['chatMessages'], 'no second post');
});

test('a retry whose check fails does not post', async () => {
  const api = fakeApi({ list: async () => { throw new Offline(); } });
  const r = await sender(api).send(CHAT, 'hi', { since: NOW - 61000 });
  assert.deepStrictEqual([r.ok, r.error, r.retryable], [false, 'Not sent (could not check whether the first try went out)', true]);
  assert.ok(!api.calls.some((c) => c[0] === 'sendChatMessage'));
});

test('a retry of one that Microsoft refused looks first too: he may have typed it again since', async () => {
  const again = { since: NOW - 61000, refused: 429 };
  const typed = fakeApi({ list: async () => ({ messages: [own('typed again', NOW - 5000, 'hi')] }) });
  assert.strictEqual((await sender(typed).send(CHAT, 'hi', again)).message.id, 'typed again');
  // it is still known to be refused after a look that failed
  const blind = fakeApi({ list: async () => { throw new Offline(); } }), r = await sender(blind).send(CHAT, 'hi', again);
  assert.deepStrictEqual([r.ok, r.error, r.refused], [false, 'Not sent (could not check whether the first try went out)', 429]);
  for (const api of [typed, blind]) assert.deepStrictEqual(api.calls.map((c) => c[0]), ['chatMessages'], 'nothing posted');
});

test('a result says when Microsoft refused every try so far: nothing went out', async () => {
  const g = (status) => new GraphError(status, 'x', 'no', null);
  const refused = async (opts, ...tries) => (await sender(fakeApi({ send: async () => { throw tries.length > 1 ? tries.shift() : tries[0]; } })).send(CHAT, 'x', opts)).refused;
  for (const status of [400, 403, 429]) {
    assert.strictEqual(await refused({}, g(status)), status);
    assert.strictEqual(await refused({ since: NOW - 61000, refused: 429 }, g(status)), status, 'a Retry, refused as the first try was');
    assert.strictEqual(await refused({ since: NOW - 61000 }, g(status)), undefined, 'the first try may have gone out');
  }
  // each of these may have gone out; the last is an answer cut off while it was read
  for (const tries of [[g(500)], [g(503)], [g(503), g(429)], [g(429), g(500)], [new GraphTimeout()], [new Offline()], [new TypeError('terminated')]]) {
    const names = tries.map((e) => e.status || e.name).join(', then ');
    assert.strictEqual(await refused({}, ...tries), undefined, names);
    assert.strictEqual(await refused({ since: NOW - 61000, refused: 429 }, ...tries), undefined, `a Retry: ${names}`);
  }
});

test('a retry while Microsoft still asks to wait says the minutes left; the last minute is waited out', async () => {
  // the look for the first try is a read, refused as any other is
  const failure = { ok: false, retryable: true, forbidden: false };
  for (const [first, said] of [[{ refused: 429 }, { error: 'Not sent: Microsoft is busy. Try again in 3 minutes.', refused: 429 }],
    [{}, { error: 'May not have gone out: Microsoft is busy. Try again in 3 minutes.' }]]) {
    const waited = [], early = fakeApi({ list: async () => { throw new GraphError(429, 'x', 'slow', 180000); } });
    assert.deepStrictEqual(await sender(early, waited).send(CHAT, 'hi', { since: NOW - 120000, ...first }), { ...failure, ...said });
    assert.deepStrictEqual([waited, early.calls.map((c) => c[0])], [[], ['chatMessages']], 'nothing waited, nothing posted');
  }
  const slept = [];
  let n = 0;
  const nearly = fakeApi({ list: async () => { if (n++ === 0) throw new GraphError(429, 'x', 'slow', 30000); return { messages: [] }; } });
  assert.strictEqual((await sender(nearly, slept).send(CHAT, 'hi', { since: NOW - 270000 })).ok, true);
  assert.deepStrictEqual([slept, nearly.calls.map((c) => c[0])], [[30000], ['chatMessages', 'chatMessages', 'sendChatMessage']]);
});

test('after a timeout, a look for the message that is asked to wait waits too, and finds it', async () => {
  let n = 0; const slept = [];
  const api = fakeApi({ send: async () => { throw new GraphTimeout(); },
    list: async () => { if (n++ === 0) throw new GraphError(429, 'x', 'slow', 20000); return { messages: [own('went', NOW + 1000, 'hi')] }; } });
  const r = await sender(api, slept).send(CHAT, 'hi');
  assert.deepStrictEqual([r.ok, r.ok && r.message.id, slept], [true, 'went', [20000]]);
});

test('a retry that finds nothing posts', async () => {
  const api = fakeApi({});
  const r = await sender(api).send(CHAT, 'hi', { since: NOW - 61000 });
  assert.strictEqual(r.ok, true);
  assert.deepStrictEqual(api.calls.map((c) => c[0]), ['chatMessages', 'sendChatMessage']);
});

test('mentions are sent with a chat message', async () => {
  const api = fakeApi({});
  await sender(api).send(CHAT, 'hi @A B', { mentions: [{ name: 'A B', userId: 'ab' }] });
  assert.strictEqual(api.calls[0][2], 'hi <at id="0">A B</at>');
  assert.strictEqual(api.calls[0][3][0].mentioned.user.id, 'ab');
});

const QUOTED = { id: '171', createdDateTime: '2026-11-18T15:00:00Z', from: { user: { id: 'b', displayName: 'Ben Carter' } }, body: { content: '<p>the question</p>' } };

test('a quote in a chat goes through replyWithQuote, with its mentions', async () => {
  const api = fakeApi({});
  await sender(api).send(CHAT, '@Ben Carter yes', { quote: QUOTED, mentions: [{ name: 'Ben Carter', userId: 'b' }] });
  assert.deepStrictEqual(api.calls, [['replyWithQuote', 'c1', '171', '<at id="0">Ben Carter</at> yes',
    [{ id: 0, mentionText: 'Ben Carter', mentioned: { user: { id: 'b', displayName: 'Ben Carter', userIdentityType: 'aadUser' } } }]]]);
});

test('a quote in a channel reply: Teams\' form built here, the text escaped', async () => {
  const api = fakeApi({});
  await sender(api).send({ kind: 'reply', teamId: 'T', channelId: 'C', postId: 'P' }, 'a <b> b', { quote: QUOTED });
  const [name, t, c, p, body, attachments] = api.calls[0];
  assert.deepStrictEqual([name, t, c, p, body], ['replyToPost', 'T', 'C', 'P', '<attachment id="171"></attachment><p>a &lt;b&gt; b</p>']);
  const content = JSON.parse(attachments[0].content);
  assert.deepStrictEqual([attachments.length, attachments[0].contentType, content.messagePreview, content.messageSender.user.tenantId], [1, 'messageReference', 'the question', 'tid']);
});

test('a quote whose send timed out is found by its text, the quote aside', async () => {
  const api = fakeApi({ send: async () => { throw new GraphTimeout(); }, list: async () => ({ messages: [own('q', NOW, '<attachment id="171"></attachment><p>yes</p>')] }) });
  const r = await sender(api).send(CHAT, 'yes', { quote: QUOTED });
  assert.deepStrictEqual([r.ok, r.message.id], [true, 'q']);
});

const REF = { kind: 'chat', userId: 'me', chatId: 'c1', id: '171' };
test('softDelete: done; a 429 waits as told and tries once more; undo', async () => {
  let n = 0; const slept = [];
  const api = fakeApi({ softDelete: async () => { if (n++ === 0) throw new GraphError(429, 'x', 'slow', 7000); return null; } });
  assert.deepStrictEqual(await sender(api, slept).softDelete(REF), { ok: true });
  assert.deepStrictEqual([slept, api.calls], [[7000], [['softDelete', REF, { undo: false }], ['softDelete', REF, { undo: false }]]]);
  await sender(api).softDelete(REF, { undo: true });
  assert.deepStrictEqual(api.calls.at(-1), ['softDelete', REF, { undo: true }]);
});

test('softDelete: a 503 without Retry-After waits 5 s; refusals and unknown outcomes say which', async () => {
  let n = 0; const slept = [];
  const busy = fakeApi({ softDelete: async () => { if (n++ === 0) throw new GraphError(503, 'x', 'busy', null); return null; } });
  assert.deepStrictEqual([await sender(busy, slept).softDelete(REF), slept], [{ ok: true }, [5000]]);
  const always = (e) => fakeApi({ softDelete: async () => { throw e; } });
  assert.deepStrictEqual(await sender(always(new GraphError(403, 'Forbidden', 'no'))).softDelete(REF), { ok: false, refused: 403 });
  assert.deepStrictEqual(await sender(always(new GraphError(429, 'x', 'slow', 0))).softDelete(REF), { ok: false, refused: 429 }, 'after its one retry');
  const long = always(new GraphError(429, 'x', 'slow', 60001)), waited = [];
  assert.deepStrictEqual([await sender(long, waited).softDelete(REF), waited, long.calls.length], [{ ok: false, refused: 429 }, [], 1], 'over a minute: at once');
  for (const e of [new GraphTimeout(), new Offline(), new GraphError(500, 'x', 'boom'), new GraphError(503, 'x', 'busy', 0)]) {
    assert.deepStrictEqual(await sender(always(e)).softDelete(REF), { ok: false, unknown: true }, e.message);
  }
});

test('a timed-out send with tag-like text and an ampersand is found by its text', async () => {
  const typed = 'use <b> for bold & stay';
  const api = fakeApi({ send: async () => { throw new GraphTimeout(); }, list: async () => ({ messages: [own('f', NOW, textToHtml(typed))] }) });
  const r = await sender(api).send(CHAT, typed);
  assert.deepStrictEqual([r.ok, r.message.id], [true, 'f']);
});
