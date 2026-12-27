'use strict';
const test = require('node:test'); const assert = require('node:assert');
const { createSender } = require('../src/sender');
const { GraphError, GraphTimeout, TooBig } = require('../src/graph');
const { Offline } = require('../src/tokenStore');
const { textToHtml } = require('../src/html');

const NOW = Date.parse('2026-11-18T16:00:00Z');
const own = (id, at, html) => ({ id, createdDateTime: new Date(at).toISOString(), from: { user: { id: 'me' } }, body: { content: html } });
function fakeApi(o) {
  const calls = [];
  // an argument left undefined at the end is as one not given
  const rec = (name, fn) => async (...a) => { while (a.at(-1) === undefined) a.pop(); calls.push([name, ...a.slice(1)]); return fn(...a); };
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
const sender = (api, slept, g = {}) => createSender({ api, g, meId: 'me', tenantId: 'tid', now: () => NOW, sleep: async (ms) => { if (slept) slept.push(ms); } });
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
  // nor is it looked for before then: Microsoft asked for no request until it
  const waits = fakeApi({ send: async () => { throw slow(503, long); } });
  await sender(waits).send(CHAT, 'hi');
  assert.deepStrictEqual(waits.calls.map((c) => c[0]), ['sendChatMessage']);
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
  assert.deepStrictEqual(api.calls[1], ['chatMessages', 'c1', { top: 50 }], 'as many as Graph gives at once');
});

test('offline reply: checks the post replies', async () => {
  const api = fakeApi({ send: async () => { throw new Offline(); }, replies: async () => [own('r9', NOW, 'yes')] });
  const r = await sender(api).send({ kind: 'reply', teamId: 'T', channelId: 'C', postId: 'P' }, 'yes');
  assert.strictEqual(r.ok, true);
  assert.deepStrictEqual(api.calls[1], ['postReplies', 'T', 'C', 'P', { top: 50 }]);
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

test("one that Teams dates a moment before the send is his all the same: its servers' clocks aren't quite alike", async () => {
  const went = own('went', NOW - 2000, 'hi'), unheard = async () => { throw new GraphTimeout(); };
  const s = sender(fakeApi({ send: unheard, list: async () => ({ messages: [went] }) })), found = { ok: true, message: went };
  assert.deepStrictEqual([await s.send(CHAT, 'hi'), await s.send(CHAT, 'hi', { since: NOW }), await s.look(CHAT, 'hi', NOW)], [found, found, found]);
});

test('a 500 is an unknown outcome: checked before Retry', async () => {
  const api = fakeApi({ send: async () => { throw new GraphError(500, 'x', 'oops', null); }, list: async () => ({ messages: [own('f', NOW, 'x')] }) });
  assert.strictEqual((await sender(api).send(CHAT, 'x')).ok, true);
  assert.strictEqual(api.calls.filter((c) => c[0] === 'sendChatMessage').length, 1);
});

// ---- a 503: Teams may have taken the message all the same, and whoever answered couldn't say (note 310, "Sending")
/** What a send came to, against a Teams whose posts and looks answer what these say, in order; the last one again and again. */
async function against({ posts, looks }, opts, text = 'hi') {
  const next = (list) => async () => { const a = list.length > 1 ? list.shift() : list[0]; if (a instanceof Error) throw a; return a; };
  const slept = [], api = fakeApi({ send: next([...posts]), list: next(looks.map((x) => (x instanceof Error ? x : { messages: x }))) });
  const r = await sender(api, slept).send(CHAT, text, opts);
  return { r, slept, did: api.calls.map((c) => (c[0] === 'chatMessages' ? 'look' : 'post')) };
}
const busy = (ms, status = 503) => new GraphError(status, 'x', 'Service unavailable', ms), WENT = own('went', NOW + 300, 'hi'), NEW = { id: 'new' };

test("a message Teams took with a 503 isn't posted again: it is looked for once the wait is over", async () => {
  assert.deepStrictEqual(await against({ posts: [busy(7000)], looks: [[WENT]] }), { r: { ok: true, message: WENT }, slept: [7000], did: ['post', 'look'] });
});

test('one that is not there after a 503 is posted once more', async () => {
  const other = own('typed before it', NOW - 60000, 'hi');
  assert.deepStrictEqual(await against({ posts: [busy(7000), NEW], looks: [[other]] }), { r: { ok: true, message: NEW }, slept: [7000], did: ['post', 'look', 'post'] });
});

const FAILED = { ok: false, retryable: true, forbidden: false }, IN_A_MINUTE = 'Microsoft is busy. Try again in a minute.';
test("after a 503, when Teams can't be asked whether it went, nothing is posted again, and it says so", async () => {
  const blind = { ...FAILED, error: 'Not sent (could not check whether the first try went out)' };
  for (const e of [new Offline(), new GraphTimeout(), new GraphError(500, 'x', 'oops', null)]) {
    assert.deepStrictEqual(await against({ posts: [busy(7000), NEW], looks: [e] }), { r: blind, slept: [7000], did: ['post', 'look'] }, e.message);
  }
  // the look waits as any read does, and then no more
  const maybe = (when) => ({ ...FAILED, error: `May not have gone out: Microsoft is busy. Try again in ${when}.` });
  assert.deepStrictEqual(await against({ posts: [busy(7000), NEW], looks: [busy(9000)] }), { r: maybe('a minute'), slept: [7000, 9000], did: ['post', 'look', 'look'] });
  assert.deepStrictEqual(await against({ posts: [busy(7000), NEW], looks: [busy(180000, 429)] }), { r: maybe('3 minutes'), slept: [7000], did: ['post', 'look'] });
});

test('the second post may have gone out with its 503 too: looked for before it says that it may not have', async () => {
  assert.deepStrictEqual(await against({ posts: [busy(7000)], looks: [[], [WENT]] }), { r: { ok: true, message: WENT }, slept: [7000, 5000], did: ['post', 'look', 'post', 'look'] });
  const maybe = { ...FAILED, error: `May not have gone out: ${IN_A_MINUTE}` };
  assert.deepStrictEqual(await against({ posts: [busy(7000)], looks: [[]] }), { r: maybe, slept: [7000, 5000], did: ['post', 'look', 'post', 'look'] });
  assert.deepStrictEqual(await against({ posts: [busy(7000), busy(9000, 429)], looks: [[]] }), { r: maybe, slept: [7000], did: ['post', 'look', 'post'] }, 'a 429 took nothing');
  assert.deepStrictEqual(await against({ posts: [busy(7000, 429), busy(9000)], looks: [[WENT]] }), { r: { ok: true, message: WENT }, slept: [7000, 5000], did: ['post', 'post', 'look'] });
  assert.deepStrictEqual(await against({ posts: [busy(7000, 429)], looks: [[]] }), { r: { ...FAILED, error: `Not sent: ${IN_A_MINUTE}`, refused: 429 }, slept: [7000], did: ['post', 'post'] });
});

test('a message has 5 s at least to show before it is looked for, whatever a 503 asks; a 429 is waited out as it asks', async () => {
  const slept = async (...posts) => (await against({ posts: [...posts, NEW], looks: [[]] })).slept;
  assert.deepStrictEqual([await slept(busy(null)), await slept(busy(0)), await slept(busy(1000)), await slept(busy(60000))], [[5000], [5000], [5000], [60000]]);
  assert.deepStrictEqual([await slept(busy(0, 429)), await slept(busy(1000, 429))], [[0], [1000]]);
});

// He can press Retry as soon as he is told that it failed, and that looks at once: so he is told once it has had its 5 s
test('one that may have gone out has its 5 s whatever its answer was, before it is looked for and before he can press Retry', async () => {
  const gone = [new GraphTimeout(), new Offline(), new GraphError(500, 'x', 'oops', null), new GraphError(504, 'x', 'oops', null)];
  for (const e of gone) {
    assert.deepStrictEqual(await against({ posts: [e], looks: [[WENT]] }), { r: { ok: true, message: WENT }, slept: [5000], did: ['post', 'look'] }, e.message);
    const no = { ...FAILED, error: 'Not sent (no answer from Teams)' };
    assert.deepStrictEqual(await against({ posts: [e], looks: [[]] }), { r: no, slept: [5000], did: ['post', 'look'] }, e.message);
    // the second of two, and a Retry's own
    assert.deepStrictEqual(await against({ posts: [busy(7000, 429), e], looks: [[]] }), { r: no, slept: [7000, 5000], did: ['post', 'post', 'look'] }, e.message);
    assert.deepStrictEqual(await against({ posts: [e], looks: [[]] }, { since: NOW - 61000 }), { r: no, slept: [5000], did: ['look', 'post', 'look'] }, e.message);
  }
  // asked for no request for longer than he is kept waiting: not looked for, and he can still press Retry at once
  const long = { ...FAILED, error: 'May not have gone out: Microsoft is busy. Try again in 5 minutes.' };
  assert.deepStrictEqual(await against({ posts: [busy(290000)], looks: [[WENT]] }), { r: long, slept: [5000], did: ['post'] });
  assert.deepStrictEqual(await against({ posts: [busy(7000), busy(290000)], looks: [[]] }), { r: long, slept: [7000, 5000], did: ['post', 'look', 'post'] });
  // refused, it didn't go: he is told at once
  assert.deepStrictEqual((await against({ posts: [new GraphError(403, 'Forbidden', 'no', null)], looks: [[]] })).slept, []);
});

test("the same words that the tab had as he sent these aren't them", async () => {
  const twin = own('twin', NOW - 2000, 'hi'), held = ['another', 'twin'];
  assert.deepStrictEqual(await against({ posts: [busy(7000), NEW], looks: [[twin]] }, { held }), { r: { ok: true, message: NEW }, slept: [7000], did: ['post', 'look', 'post'] });
  assert.deepStrictEqual((await against({ posts: [busy(7000), NEW], looks: [[WENT, twin]] }, { held })).r.message, WENT);
  // nor for his Retry, nor a page that comes back
  assert.deepStrictEqual(await against({ posts: [NEW], looks: [[twin]] }, { since: NOW, held }), { r: { ok: true, message: NEW }, slept: [], did: ['look', 'post'] });
  const look = async (...there) => (await sender(fakeApi({ list: async () => ({ messages: there }) })).look(CHAT, 'hi', NOW, [], held)).ok;
  assert.deepStrictEqual([await look(twin), await look(WENT, twin)], [false, true]);
});

test("a Retry's 503: what is looked for is any try of it, from the first one on", async () => {
  const first = own('the first try, shown late', NOW - 60000, 'hi');
  assert.deepStrictEqual(await against({ posts: [busy(7000), NEW], looks: [[], [first]] }, { since: NOW - 61000 }), { r: { ok: true, message: first }, slept: [7000], did: ['look', 'post', 'look'] });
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
  // each of these may have gone out: the last too, an error of no kind known here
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
  assert.deepStrictEqual([r.ok, r.ok && r.message.id, slept], [true, 'went', [5000, 20000]]);
});

test('a retry that finds nothing posts', async () => {
  const api = fakeApi({});
  const r = await sender(api).send(CHAT, 'hi', { since: NOW - 61000 });
  assert.strictEqual(r.ok, true);
  assert.deepStrictEqual(api.calls.map((c) => c[0]), ['chatMessages', 'sendChatMessage']);
});

// ---- a message a page was left with, its answer heard by nobody (note 310, "Sending"): looked for, never posted
const HOUR = 3600000;
test('a look finds the message that went out, an hour ago too, where it went', async () => {
  const before = own('typed before it', NOW - HOUR - 60000, 'hi'), went = own('went', NOW - HOUR + 2000, '<p>hi</p>');
  const lists = { list: async () => ({ messages: [went, before], posts: [went, before] }), replies: async () => [went, before] };
  for (const [target, read] of [[CHAT, ['chatMessages', 'c1']], [{ kind: 'post', teamId: 'T', channelId: 'C' }, ['channelMessages', 'T', 'C']],
    [{ kind: 'reply', teamId: 'T', channelId: 'C', postId: 'P' }, ['postReplies', 'T', 'C', 'P']]]) {
    const api = fakeApi(lists);
    assert.deepStrictEqual(await sender(api).look(target, 'hi', NOW - HOUR), { ok: true, message: went });
    assert.deepStrictEqual(api.calls, [[...read, { top: 50 }]]);
  }
});

test("a look that finds none says Not sent, one that couldn't be made says that: each with Retry, and nothing posted", async () => {
  const fails = (e) => async () => { throw e; }, blind = 'Not sent (could not check whether the first try went out)';
  for (const [list, error] of [
    [async () => ({ messages: [own('other words', NOW, 'hello'), own('typed before it', NOW - HOUR, 'hi')] }), 'Not sent'],
    [fails(new Offline()), blind], [fails(new GraphError(403, 'Forbidden', 'no', null)), blind],
    [fails(new GraphError(429, 'x', 'slow', 180000)), 'May not have gone out: Microsoft is busy. Try again in 3 minutes.'],
  ]) {
    const api = fakeApi({ list });
    assert.deepStrictEqual(await sender(api).look(CHAT, 'hi', NOW - 60000), { ok: false, error, retryable: true, forbidden: false });
    assert.deepStrictEqual(api.calls.map((c) => c[0]), ['chatMessages'], error);
  }
  const twice = fakeApi({ list: fails(busy(9000)) });   // it waits as any read does, and then no more
  assert.deepStrictEqual(await sender(twice).look(CHAT, 'hi', NOW - 60000), { ...FAILED, error: `May not have gone out: ${IN_A_MINUTE}` });
  assert.strictEqual(twice.calls.length, 2);
});

test('a look for one he sent just now waits until it has had its 5 s to show; one from before that is looked for at once', async () => {
  const waited = async (ago) => { const slept = []; await sender(fakeApi({}), slept).look(CHAT, 'hi', NOW - ago); return slept; };
  assert.deepStrictEqual([await waited(0), await waited(1000), await waited(4999), await waited(5000), await waited(HOUR)], [[5000], [4000], [1], [], []]);
  assert.deepStrictEqual(await waited(-HOUR), [5000], 'sent later than now, by a clock put back since: no longer than that');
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

// ---- images he pasted (note 310, "An image he pastes")
const PNG = { type: 'image/png', data: 'iVBORw==', width: 1600, height: 980, size: 4 };
const JPG = { type: 'image/jpeg', data: '/9j/4AAQ', width: 300, height: 100, size: 6 };
const tag = (n, w, h) => `<img src="../hostedContents/${n}/$value" width="${w}" height="${h}" style="vertical-align:bottom; width:${w}px; height:${h}px">`;
const content = (n, { data, type }) => ({ '@microsoft.graph.temporaryId': String(n), contentBytes: data, contentType: type });

test('images go after the text, in the order he pasted them, shown in Teams at most 640 wide and 250 high; one alone goes too', async () => {
  const api = fakeApi({}), wide = { ...JPG, width: 1280, height: 80 }, line = { ...PNG, width: 6400, height: 4 }, pole = { ...PNG, width: 4, height: 2500 };
  await sender(api).send(CHAT, 'a < b', { images: [PNG, JPG, wide] });
  await sender(api).send(CHAT, '', { images: [JPG] });
  await sender(api).send(CHAT, '', { images: [line, pole] });
  assert.deepStrictEqual(api.calls, [
    ['sendChatMessage', 'c1', ['a &lt; b', tag(1, 408, 250), tag(2, 300, 100), tag(3, 640, 40)].join('<br>'), undefined, [content(1, PNG), content(2, JPG), content(3, wide)]],
    ['sendChatMessage', 'c1', tag(1, 300, 100), undefined, [content(1, JPG)]],
    ['sendChatMessage', 'c1', [tag(1, 640, 1), tag(2, 1, 250)].join('<br>'), undefined, [content(1, line), content(2, pole)]]]);
});

test('images go with a mention, a quote, a post and a reply', async () => {
  const api = fakeApi({}), images = [JPG], hosted = [content(1, JPG)], img = tag(1, 300, 100);
  const channel = { teamId: 'T', channelId: 'C' }, ben = [{ name: 'Ben Doe', userId: 'b' }];
  await sender(api).send(CHAT, '@Ben Doe', { images, mentions: ben });
  await sender(api).send(CHAT, 'yes', { images, quote: QUOTED });
  await sender(api).send({ kind: 'post', ...channel }, 'p', { images });
  await sender(api).send({ kind: 'reply', ...channel, postId: 'P' }, 'r', { images });
  await sender(api).send({ kind: 'reply', ...channel, postId: 'P' }, 'q', { images, quote: QUOTED });
  // a mention's list and a quote's attachment, whose own tests are above, by how many there are
  assert.deepStrictEqual(api.calls.map((c) => c.map((x, i) => (i < c.length - 1 && Array.isArray(x) ? x.length : x))), [
    ['sendChatMessage', 'c1', `<at id="0">Ben Doe</at><br>${img}`, 1, hosted],
    ['replyWithQuote', 'c1', '171', `yes<br>${img}`, undefined, hosted],
    ['postChannelMessage', 'T', 'C', `p<br>${img}`, hosted],
    ['replyToPost', 'T', 'C', 'P', `r<br>${img}`, undefined, hosted],
    ['replyToPost', 'T', 'C', 'P', `<attachment id="171"></attachment><p>q<br>${img}</p>`, 1, hosted]]);
});

/** A message of his as Teams gives it back, with an image for each of `contents`, named by the size Graph has for it. */
const withImages = (id, text, ...contents) => own(id, NOW, [text, ...contents.map((x) => `<img src="https://graph.microsoft.com/v1.0/chats/c1/messages/${id}/hostedContents/${x}/$value" width="9" height="9">`)].filter(Boolean).join('<br>'));
/** Graph, whose hosted contents are as many bytes as their names say, no more than asked for; `fails`: what each read is answered first. */
function images(...fails) {
  return { bytes: async (url, { max }) => {
    const size = Number(/hostedContents\/([^/]+)\//.exec(url)[1]), fail = fails.shift();
    if (fail) throw fail;
    if (!(size <= max)) throw new TooBig(size);
    return { buf: Buffer.alloc(size), type: 'image/png' };
  } };
}
const timedOut = (...messages) => fakeApi({ send: async () => { throw new GraphTimeout(); }, list: async () => ({ messages }) });

test('a message with images whose send timed out is found by its text and its images, not taken for another of his', async () => {
  const others = [withImages('no image', 'look'), withImages('one of them', 'look', 4), withImages('another size', 'look', 4, 5), withImages('a big one', 'look', 4, 9000000),
    withImages('one more', 'look', 4, 6, 6), withImages('the other way round', 'look', 6, 4), withImages('other words', 'see', 4, 6),
    own('one from a link', NOW, 'look<br><img src="https://media.example/a.gif"><br><img src="https://graph.microsoft.com/v1.0/chats/c1/messages/9/hostedContents/4/$value">')];
  const went = withImages('went', 'look', 4, 6);
  const r = await sender(timedOut(...others, went), null, images()).send(CHAT, 'look', { images: [PNG, JPG] });
  assert.deepStrictEqual([r.ok, r.message && r.message.id], [true, 'went']);
  const none = timedOut(...others);
  assert.deepStrictEqual(await sender(none, null, images()).send(CHAT, 'look', { images: [PNG, JPG] }), { ok: false, error: 'Not sent (no answer from Teams)', retryable: true, forbidden: false });
  // a text alone isn't one that has an image too
  assert.strictEqual((await sender(timedOut(withImages('with one', 'look', 4)), null, images()).send(CHAT, 'look')).ok, false);
});

test('an image alone is found by its size, and another image alone, sent since, is not it: his Retry sends it', async () => {
  const other = withImages('other', '', 5), went = withImages('went', '', 4), retry = { since: NOW - 60000, images: [PNG] };
  const found = fakeApi({ list: async () => ({ messages: [other, went] }) });
  assert.strictEqual((await sender(found, null, images()).send(CHAT, '', retry)).message.id, 'went');
  const not = fakeApi({ list: async () => ({ messages: [other] }) });
  assert.strictEqual((await sender(not, null, images()).send(CHAT, '', retry)).message.id, 'n');
  assert.deepStrictEqual([found, not].map((api) => api.calls.map((c) => c[0])), [['chatMessages'], ['chatMessages', 'sendChatMessage']]);
});

test("an image Graph won't give back leaves it unknown whether the message went out: his Retry posts nothing; one it is too busy for is read again", async () => {
  const api = fakeApi({ list: async () => ({ messages: [withImages('went', 'look', 4)] }) }), slept = [], retry = { since: NOW - 60000, images: [PNG] };
  const r = await sender(api, slept, images(new GraphError(404, 'NotFound', 'no'))).send(CHAT, 'look', retry);
  assert.deepStrictEqual([r.ok, r.error, r.retryable], [false, 'Not sent (could not check whether the first try went out)', true]);
  assert.strictEqual((await sender(api, slept, images(new GraphError(429, 'x', 'slow'))).send(CHAT, 'look', retry)).message.id, 'went');
  assert.deepStrictEqual([slept, api.calls.map((c) => c[0])], [[5000], ['chatMessages', 'chatMessages']]);
});

test('a message with images that nobody heard of is looked for by their sizes, all that a page keeps of them', async () => {
  const api = fakeApi({ list: async () => ({ messages: [withImages('other', 'look', 5), withImages('went', 'look', 4)] }) });
  const look = async (...sizes) => { const r = await sender(api, null, images()).look(CHAT, 'look', NOW - 60000, sizes.map((size) => ({ size }))); return r.ok ? r.message.id : r.error; };
  assert.deepStrictEqual([await look(4), await look(7), await look()], ['went', 'Not sent', 'Not sent']);
});
