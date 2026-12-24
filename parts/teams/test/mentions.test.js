'use strict';
const test = require('node:test'); const assert = require('node:assert');
const { createMentionState, channelHits, SEEN_CAP, FLAGS_CAP } = require('../src/mentions');

function memento() { const m = new Map(); return { get: (k) => m.get(k), update: (k, v) => { m.set(k, JSON.parse(JSON.stringify(v))); return Promise.resolve(); }, _m: m }; }

test('flag and clear persist', () => {
  const mm = memento();
  const s = createMentionState(mm, () => 1000);
  s.flag('chat:1', 'm1');
  assert.deepStrictEqual(createMentionState(mm, () => 2000).flagged(), ['chat:1'], 'survives a restart');
  s.clear('chat:1');
  assert.deepStrictEqual(createMentionState(mm, () => 2000).flagged(), []);
  assert.deepStrictEqual(s.flagged(), []);
});

const T1 = '2026-11-18T10:00:00Z', T2 = '2026-11-18T10:05:00Z';

test('a conversation keeps each mention it is flagged for, with when it was sent, until it is cleared', () => {
  const mm = memento();
  const s = createMentionState(mm, () => 1000);
  assert.deepStrictEqual(s.flagsOf('chat:1'), []);
  for (const [conv, id, time] of [['chat:1', 'm2', T2], ['chat:1', 'm1', T1], ['chat:2', 'n1', T1], ['chat:1', 'm2', T2]]) s.flag(conv, id, time);
  const both = [{ id: 'm2', time: T2 }, { id: 'm1', time: T1 }];
  assert.deepStrictEqual([s.flagsOf('chat:1'), createMentionState(mm, () => 2000).flagsOf('chat:1')], [both, both], 'each once, after a restart too');
  s.clear('chat:1'); s.flag('chat:1', 'm3', T2);
  assert.deepStrictEqual([s.flagsOf('chat:1'), s.flagsOf('chat:2')], [[{ id: 'm3', time: T2 }], [{ id: 'n1', time: T1 }]], 'cleared, nothing of them is left');
  for (let i = 0; i < FLAGS_CAP + 5; i++) s.flag('chat:1', 'x' + i, T1);
  assert.deepStrictEqual([FLAGS_CAP, s.flagsOf('chat:1').length, s.flagsOf('chat:1').at(-1).id], [50, 50, 'x54']);
  s.reset();
  assert.deepStrictEqual([s.flagsOf('chat:1'), createMentionState(mm, () => 2000).flagsOf('chat:1'), mm.get('chirp.mentions').flags], [[], [], {}], 'nothing kept');
});

test('settle drops each mention that is over, and a conversation with none left, in one write', () => {
  const mm = memento(); let writes = 0;
  const s = createMentionState({ get: mm.get, update: (k, v) => { writes++; return mm.update(k, v); } }, () => 1000);
  for (const [conv, id] of [['a', '1'], ['a', '2'], ['a', '3'], ['b', '4'], ['c', '5']]) s.flag(conv, id, T1);
  writes = 0;
  s.settle((conv, f) => (conv === 'a' && f.id !== '1') || (conv === 'b' && f.time === T1));
  assert.deepStrictEqual([s.flagged(), s.flagsOf('a'), writes], [['a', 'c'], [{ id: '1', time: T1 }], 1]);
  assert.deepStrictEqual(mm.get('chirp.mentions').flagged, { a: '1', c: '5' }, "what an older build reads: one that is left");
  assert.deepStrictEqual(Object.keys(mm.get('chirp.mentions').flags), ['a', 'c'], 'nothing kept of what is over');
  s.settle(() => false);
  assert.strictEqual(writes, 1, 'nothing over, nothing written');
});

test('a flag an older build kept has no time, and gains it when its message is found again', () => {
  const mm = memento();
  mm.update('chirp.mentions', { flagged: { 'chat:9': 'm9' }, seen: [], baseline: 1 });
  const s = createMentionState(mm, () => 1000);
  assert.deepStrictEqual([s.flagged(), s.flagsOf('chat:9')], [['chat:9'], [{ id: 'm9', time: null }]]);
  s.flag('chat:9', 'm9', T1);
  assert.deepStrictEqual(createMentionState(mm, () => 1000).flagsOf('chat:9'), [{ id: 'm9', time: T1 }]);
  // that build in another window flags another message, and leaves this one's list beside it
  mm.update('chirp.mentions', Object.assign({}, mm.get('chirp.mentions'), { flagged: { 'chat:9': 'm10' } }));
  assert.deepStrictEqual(createMentionState(mm, () => 1000).flagsOf('chat:9'), [{ id: 'm10', time: null }]);
});

test('seen keeps the last 500', () => {
  const s = createMentionState(memento(), () => 1);
  for (let i = 0; i < SEEN_CAP + 10; i++) s.markSeen('m' + i);
  assert.strictEqual(SEEN_CAP, 500);
  assert.strictEqual(s.seen('m0'), false);
  assert.strictEqual(s.seen('m10'), true);
  assert.strictEqual(s.seen('m509'), true);
});

test('baseline is set once', () => {
  const mm = memento();
  assert.strictEqual(createMentionState(mm, () => 1000).baseline(), 1000);
  assert.strictEqual(createMentionState(mm, () => 5000).baseline(), 1000);
});

test('channelHits keeps channel messages only', () => {
  const hits = [
    { resource: { id: 'a', chatId: '19:x@thread.v2', createdDateTime: 't1' } },
    { resource: { id: 'b', channelIdentity: { teamId: 'T', channelId: 'C' }, createdDateTime: 't2' } },
    { resource: { id: 'c', replyToId: 'b', channelIdentity: { teamId: 'T', channelId: 'C' }, createdDateTime: 't3' } },
    { resource: { id: 'd', channelIdentity: { teamId: 'T' } } },
    {},
  ];
  assert.deepStrictEqual(channelHits(hits), [
    { teamId: 'T', channelId: 'C', messageId: 'b', replyToId: null, created: 't2', link: null, from: null },
    { teamId: 'T', channelId: 'C', messageId: 'c', replyToId: 'b', created: 't3', link: null, from: null },
  ]);
  const who = { user: { id: 'u' } };
  assert.deepStrictEqual(channelHits([{ resource: { id: 'd', channelIdentity: { teamId: 'T', channelId: 'C' }, createdDateTime: 't4', webUrl: 'https://x/l', from: who } }])[0],
    { teamId: 'T', channelId: 'C', messageId: 'd', replyToId: null, created: 't4', link: 'https://x/l', from: who }, 'the link and the sender come along');
  assert.strictEqual(channelHits([{ resource: { id: 'd', channelIdentity: { teamId: 'T', channelId: 'C' }, webLink: 'https://x/w' } }])[0].link, 'https://x/w', 'webLink is the link too');
});

// ---- the channel mention scan (Task 13)
const { scanChannelMentions } = require('../src/mentions');
const ME = { id: 'me', displayName: 'Sean Ahn' };
const hit = (id, created, o) => ({ resource: Object.assign({ id, createdDateTime: created, channelIdentity: { teamId: 'T', channelId: 'C' } }, o) });
/**
 * A fake api for the scan. `hits`: an array every search returns, or an object keyed by query string (a value that is an
 * Error is thrown). `messages`: by id for a post, by `root/id` for a reply (an Error is thrown). `posts`: what the
 * channel's newest posts read gives (an Error is thrown).
 */
function scanApi(hits, messages, posts = []) {
  const calls = [];
  const forQuery = (q) => { const h = Array.isArray(hits) ? hits : hits[q]; if (h instanceof Error) throw h; return h || []; };
  return {
    calls,
    searchMessages: async (g, q, size) => { calls.push(['search', q, size]); return forQuery(q); },
    channelMessage: async (g, t, c, id, replyTo) => { calls.push(['get', t, c, id, replyTo]); const m = messages[replyTo ? `${replyTo}/${id}` : id]; if (m instanceof Error) throw m; return m; },
    channelMessages: async (g, t, c, { top } = {}) => { calls.push(['posts', t, c, top]); if (posts instanceof Error) throw posts; return { posts, next: null }; },
  };
}
const searches = (api) => api.calls.filter((c) => c[0] === 'search').map((c) => c[1]);
const gets = (api) => api.calls.filter((c) => c[0] === 'get').map((c) => c.slice(3));
const said = (mentioned) => ({ mentions: mentioned ? [{ mentioned: { user: { id: 'me' } } }] : [] });

test('only real mentions flag', async () => {
  const st = createMentionState(memento(), () => Date.parse('2026-11-18T00:00:00Z'));
  const api = scanApi([hit('a', '2026-11-18T10:00:00Z'), hit('b', '2026-11-18T10:01:00Z', { replyToId: 'a' })], { a: said(false), 'a/b': said(true) });
  await scanChannelMentions({ api, g: {}, me: ME, state: st });
  assert.deepStrictEqual(api.calls.slice(0, 2), [['search', '"Sean"', 25], ['search', 'IsMentioned:true', 25]], 'the first name, then the IsMentioned search');
  assert.deepStrictEqual(api.calls.slice(2), [['get', 'T', 'C', 'a', null], ['get', 'T', 'C', 'b', 'a']], 'each hit fetched once though both searches gave it');
  assert.deepStrictEqual(st.flagged(), ['channel:T/C']);
});

test("a channel's flag has the time of the message that mentions him, and how far he had cleared the channel before it was found", async () => {
  const time = '2026-11-18T09:59:58Z', message = Object.assign({ createdDateTime: time }, said(true));
  for (const late of [null, T2]) {
    const st = createMentionState(memento(), () => Date.parse('2026-11-18T00:00:00Z')), asked = [];
    await scanChannelMentions({ api: scanApi([hit('a', T1)], { a: message }), g: {}, me: ME, state: st, lateBy: (...a) => { asked.push(a); return late; } });
    assert.deepStrictEqual([st.flagsOf('channel:T/C'), asked], [[late ? { id: 'a', time, late } : { id: 'a', time }], [['channel:T/C', { id: 'a', time }]]]);
  }
});

test('seen hits are not refetched', async () => {
  const st = createMentionState(memento(), () => Date.parse('2026-11-18T00:00:00Z'));
  const api = scanApi([hit('a', '2026-11-18T10:00:00Z')], { a: said(false) });
  await scanChannelMentions({ api, g: {}, me: ME, state: st });
  await scanChannelMentions({ api, g: {}, me: ME, state: st });
  assert.strictEqual(api.calls.filter((c) => c[0] === 'get').length, 1);
});

test('hits before baseline ignored', async () => {
  const st = createMentionState(memento(), () => Date.parse('2026-11-18T12:00:00Z'));
  const api = scanApi([hit('a', '2026-11-18T10:00:00Z')], { a: said(true) });
  await scanChannelMentions({ api, g: {}, me: ME, state: st });
  assert.deepStrictEqual(api.calls.filter((c) => c[0] === 'get'), []);
  assert.deepStrictEqual(st.flagged(), []);
});

test('a hit that fails to fetch is tried again next time', async () => {
  const st = createMentionState(memento(), () => Date.parse('2026-11-18T00:00:00Z'));
  const messages = { a: new Error('503') };
  const api = scanApi([hit('a', '2026-11-18T10:00:00Z')], messages);
  await scanChannelMentions({ api, g: {}, me: ME, state: st });
  assert.deepStrictEqual(st.flagged(), []);
  messages.a = said(true);
  await scanChannelMentions({ api, g: {}, me: ME, state: st });
  assert.deepStrictEqual(st.flagged(), ['channel:T/C']);
});

test('a hit that is not found is not tried again', async () => {
  const st = createMentionState(memento(), () => Date.parse('2026-11-18T00:00:00Z'));
  const api = scanApi([hit('a', '2026-11-18T10:00:00Z')], { a: Object.assign(new Error('nf'), { status: 404 }) });
  await scanChannelMentions({ api, g: {}, me: ME, state: st });
  await scanChannelMentions({ api, g: {}, me: ME, state: st });
  assert.strictEqual(api.calls.filter((c) => c[0] === 'get').length, 1);
});

const SINCE = Date.parse('2026-11-11T00:00:00Z');
test('a hit the flags looked at before Needs you existed is fetched once more for Needs you, then never again', async () => {
  const st = createMentionState(memento(), () => Date.parse('2026-11-18T00:00:00Z'));
  st.markSeen('a');   // looked at by the flags before the update
  const api = scanApi([hit('a', '2026-11-18T10:00:00Z')], { a: Object.assign(said(true), { id: 'a' }) });
  const heard = [];
  const pass = () => scanChannelMentions({ api, g: {}, me: ME, state: st, since: SINCE, onMention: (x) => heard.push(x) });
  await pass(); await pass();
  assert.strictEqual(api.calls.filter((c) => c[0] === 'get').length, 1);
  assert.deepStrictEqual(heard.map((x) => [x.teamId, x.channelId, x.message.id, x.replyToId]), [['T', 'C', 'a', null]]);
  assert.deepStrictEqual(st.flagged(), [], 'the flags had looked at it already');
  st.reset(); await pass();
  assert.strictEqual(api.calls.filter((c) => c[0] === 'get').length, 2, 'Sign Out forgets what Needs you looked at');
});

test('Needs you hears the hits at or after since; the flags still go by the baseline', async () => {
  const st = createMentionState(memento(), () => Date.parse('2026-11-18T12:00:00Z'));
  const api = scanApi([hit('old', '2026-11-10T10:00:00Z'), hit('mid', '2026-11-18T10:00:00Z', { channelIdentity: { teamId: 'T', channelId: 'M' } }), hit('new', '2026-11-18T13:00:00Z')],
    { old: said(true), mid: Object.assign(said(true), { id: 'mid' }), new: Object.assign(said(true), { id: 'new' }) });
  const heard = [];
  await scanChannelMentions({ api, g: {}, me: ME, state: st, since: SINCE, onMention: (x) => heard.push(x.message.id) });
  assert.deepStrictEqual(api.calls.filter((c) => c[0] === 'get').map((c) => c[3]), ['mid', 'new']);
  assert.deepStrictEqual(heard, ['mid', 'new']);
  assert.deepStrictEqual(st.flagged(), ['channel:T/C'], "'mid' is older than the baseline: Needs you only");
});

test("Needs you's seen list holds under one look-back start; a new start (the folder emptied and claimed again) looks at the hits once more", async () => {
  const mm = memento();
  const at12 = () => Date.parse('2026-11-18T12:00:00Z');   // a baseline after the hit: every fetch here is Needs you's
  const api = scanApi([hit('a', '2026-11-18T10:00:00Z')], { a: Object.assign(said(true), { id: 'a' }) });
  const heard = [];
  const pass = (st, since) => scanChannelMentions({ api, g: {}, me: ME, state: st, since, onMention: (x) => heard.push(x.message.id) });
  const gets = () => api.calls.filter((c) => c[0] === 'get').length;
  await pass(createMentionState(mm, at12), SINCE);
  const st = createMentionState(mm, at12);   // a restart keeps the list, and the start it was made under
  await pass(st, SINCE);
  assert.deepStrictEqual([gets(), heard], [1, ['a']]);
  const LATER = Date.parse('2026-11-12T00:00:00Z');
  await pass(st, LATER); await pass(st, LATER);
  assert.deepStrictEqual([gets(), heard], [2, ['a', 'a']], 'fetched once more under the new start, and heard, then never again');
});

// ---- the two searches, his own hits, and replies (design 310, "Polling and mentions", 2026-12-22)
const { nameQuery, MENTIONED_QUERY, parentFromLink } = require('../src/mentions');
const T0 = () => Date.parse('2026-12-22T00:00:00Z');
const at = (h) => `2026-12-22T${h}:00:00Z`;
const gone = () => Object.assign(new Error('nf'), { status: 404 });
const scan = (api, st, lines, more = {}) => scanChannelMentions(Object.assign({ api, g: {}, me: ME, state: st, log: (l) => lines.push(l) }, more));

test('the name searched for is the first name, in quotes', () => {
  assert.strictEqual(nameQuery({ displayName: 'Sean Ahn' }), '"Sean"');
  assert.strictEqual(nameQuery({ displayName: 'Ahn, Sean', givenName: 'Sean' }), '"Sean"', 'givenName first');
  assert.strictEqual(nameQuery({ displayName: 'Sean Ahn', givenName: '  ' }), '"Sean"', 'a blank givenName is none');
  assert.strictEqual(nameQuery({ displayName: 'Ahn, Sean' }), '"Ahn"', 'without givenName, the first word, its comma off');
  assert.strictEqual(nameQuery({ displayName: 'Cher' }), '"Cher"');
  assert.strictEqual(nameQuery({ displayName: '' }), null, 'no name: no name search');
  assert.strictEqual(MENTIONED_QUERY, 'IsMentioned:true');
});

test('each pass runs the name search and the IsMentioned search; a hit both find is fetched once, and the log says who found what', async () => {
  const st = createMentionState(memento(), T0);
  const api = scanApi({ '"Sean"': [hit('a', at('10')), hit('b', at('11'))], 'IsMentioned:true': [hit('b', at('11')), hit('c', at('12'))] }, { a: said(false), b: said(true), c: said(true) });
  const lines = [];
  await scan(api, st, lines);
  assert.deepStrictEqual(searches(api), ['"Sean"', 'IsMentioned:true']);
  assert.deepStrictEqual(gets(api), [['a', null], ['b', null], ['c', null]]);
  assert.deepStrictEqual(st.flagged(), ['channel:T/C']);
  assert.deepStrictEqual(lines, [
    'channel mention a in T/C: found by name, a post, mentions him: no',
    'channel mention b in T/C: found by both, a post, mentions him: yes',
    'channel mention c in T/C: found by mentioned, a post, mentions him: yes',
  ]);
});

test('without a name, only the IsMentioned search runs', async () => {
  const api = scanApi({ 'IsMentioned:true': [hit('a', at('10'))] }, { a: said(true) });
  const st = createMentionState(memento(), T0);
  await scan(api, st, [], { me: { id: 'me', displayName: '' } });
  assert.deepStrictEqual(searches(api), ['IsMentioned:true']);
  assert.deepStrictEqual(st.flagged(), ['channel:T/C']);
});

test('the IsMentioned search refused (400) is not asked again this session, and the name hits still count', async () => {
  const st = createMentionState(memento(), T0);
  const api = scanApi({ '"Sean"': [hit('a', at('10'))], 'IsMentioned:true': Object.assign(new Error('bad'), { status: 400 }) }, { a: said(true) });
  const lines = [];
  await scan(api, st, lines); await scan(api, st, lines);
  assert.deepStrictEqual(searches(api), ['"Sean"', 'IsMentioned:true', '"Sean"']);
  assert.deepStrictEqual(st.flagged(), ['channel:T/C']);
  assert.deepStrictEqual(lines.filter((l) => l.includes('IsMentioned')), ['channel mentions: the IsMentioned search failed (400 bad); not asked again this session']);
  const st2 = createMentionState(memento(), T0);   // a new session asks again
  const api2 = scanApi({ '"Sean"': [], 'IsMentioned:true': [] }, {});
  await scan(api2, st2, []);
  assert.deepStrictEqual(searches(api2), ['"Sean"', 'IsMentioned:true']);
});

test('another failure of the IsMentioned search skips only this pass, said once', async () => {
  const st = createMentionState(memento(), T0);
  const api = scanApi({ '"Sean"': [], 'IsMentioned:true': Object.assign(new Error('down'), { status: 503 }) }, {});
  const lines = [];
  await scan(api, st, lines); await scan(api, st, lines);
  assert.deepStrictEqual(searches(api), ['"Sean"', 'IsMentioned:true', '"Sean"', 'IsMentioned:true']);
  assert.deepStrictEqual(lines, ['channel mentions: the IsMentioned search failed (503 down); skipped this pass']);
});

test('the name search failing still throws, as before', async () => {
  const st = createMentionState(memento(), T0);
  const api = scanApi({ '"Sean"': Object.assign(new Error('down'), { status: 503 }), 'IsMentioned:true': [] }, {});
  await assert.rejects(scan(api, st, []), /down/);
});

test('his own messages the searches find are not fetched, and are not looked at again', async () => {
  const me = { id: 'me', displayName: 'Sean Ahn', mail: 'Sean@Example.com' };
  const st = createMentionState(memento(), T0);
  const hits = [
    hit('a', at('10'), { from: { user: { id: 'me' } } }),
    hit('b', at('11'), { from: { emailAddress: { name: 'Sean Ahn', address: 'sean@example.com' } } }),
    hit('c', at('12'), { from: { user: { id: 'other' } } }),
    hit('d', at('13'), { from: { emailAddress: { name: 'Sean Ahn', address: 'other.sean@example.com' } } }),
    hit('e', at('14')),
  ];
  const api = scanApi(hits, { c: said(false), d: said(true), e: said(false) });
  const lines = [];
  await scan(api, st, lines, { me }); await scan(api, st, lines, { me });
  assert.deepStrictEqual(gets(api), [['c', null], ['d', null], ['e', null]], 'a and b skipped; nothing fetched twice');
  assert.deepStrictEqual(st.flagged(), ['channel:T/C']);
  assert.deepStrictEqual(lines.slice(0, 2), ['channel mention a in T/C: found by both, his own', 'channel mention b in T/C: found by both, his own']);
  assert.strictEqual(lines.length, 5, 'the second pass had nothing new to say');
});

test("a sender's name alone does not make a hit his own", async () => {
  const me = { id: 'me', displayName: 'Sean Ahn', mail: 'sean@example.com' };
  const api = scanApi([hit('a', at('10'), { from: { emailAddress: { name: 'Sean Ahn' } } })], { a: said(true) });
  const st = createMentionState(memento(), T0);
  await scan(api, st, [], { me });
  assert.deepStrictEqual(gets(api), [['a', null]]);
});

test("the thread's root from a Teams message link", () => {
  const link = (id, parent) => `https://teams.microsoft.com/l/message/19%3Achan%40thread.tacv2/${id}?groupId=T&tenantId=x&createdTime=${id}&parentMessageId=${parent}`;
  assert.strictEqual(parentFromLink(link('r1', 'p1'), 'r1'), 'p1');
  assert.strictEqual(parentFromLink(link('p1', 'p1'), 'p1'), null, 'a post is its own parent');
  assert.strictEqual(parentFromLink('https://outlook.office365.com/owa/?ItemID=AAMk&exvsurl=1&viewmodel=ReadMessageItem', 'r1'), null, 'a mail link says nothing');
  assert.strictEqual(parentFromLink('https://teams.microsoft.com/l/message/19%3Achan%40thread.tacv2/r1?groupId=T', 'r1'), null, 'no parent given');
  assert.strictEqual(parentFromLink('not a url', 'r1'), null);
  assert.strictEqual(parentFromLink(null, 'r1'), null);
});

test('a reply the search found is fetched through its thread, from the link', async () => {
  const link = 'https://teams.microsoft.com/l/message/19%3Achan%40thread.tacv2/r1?groupId=T&tenantId=x&createdTime=1&parentMessageId=p1';
  for (const field of ['webUrl', 'webLink']) {
    const st = createMentionState(memento(), T0);
    const api = scanApi([hit('r1', at('10'), { [field]: link })], { r1: gone(), 'p1/r1': Object.assign(said(true), { id: 'r1' }) });
    const heard = [], lines = [];
    await scan(api, st, lines, { since: T0(), onMention: (x) => heard.push([x.message.id, x.replyToId]) });
    assert.deepStrictEqual(gets(api), [['r1', null], ['r1', 'p1']], field);
    assert.deepStrictEqual(heard, [['r1', 'p1']], `${field}: Needs you hears the reply with its thread`);
    assert.deepStrictEqual(st.flagged(), ['channel:T/C']);
    assert.deepStrictEqual(lines, ['channel mention r1 in T/C: found by both, a reply in p1, mentions him: yes']);
  }
});

test("a reply without a usable link is found among the channel's newest posts' replies", async () => {
  const st = createMentionState(memento(), T0);
  const posts = [{ id: 'p0', replies: [] }, { id: 'p1', replies: [{ id: 'x' }, Object.assign(said(true), { id: 'r1' })] }];
  const api = scanApi([hit('r1', at('10'))], { r1: gone() }, posts);
  const heard = [], lines = [];
  await scan(api, st, lines, { since: T0(), onMention: (x) => heard.push([x.message.id, x.replyToId]) });
  assert.deepStrictEqual(api.calls.slice(2), [['get', 'T', 'C', 'r1', null], ['posts', 'T', 'C', 20]], 'one read of the newest posts, no further fetch');
  assert.deepStrictEqual(heard, [['r1', 'p1']]);
  assert.deepStrictEqual(st.flagged(), ['channel:T/C']);
  assert.deepStrictEqual(lines, ['channel mention r1 in T/C: found by both, a reply in p1, mentions him: yes']);
});

test("the link's thread gone falls back to the newest posts", async () => {
  const st = createMentionState(memento(), T0);
  const link = 'https://teams.microsoft.com/l/message/19%3Achan%40thread.tacv2/r1?parentMessageId=p9';
  const api = scanApi([hit('r1', at('10'), { webUrl: link })], { r1: gone(), 'p9/r1': gone() }, [{ id: 'p1', replies: [Object.assign(said(true), { id: 'r1' })] }]);
  await scan(api, st, []);
  assert.deepStrictEqual(api.calls.slice(2), [['get', 'T', 'C', 'r1', null], ['get', 'T', 'C', 'r1', 'p9'], ['posts', 'T', 'C', 20]]);
  assert.deepStrictEqual(st.flagged(), ['channel:T/C']);
});

test('a reply found in a thread is a mention only when it names him', async () => {
  const st = createMentionState(memento(), T0);
  const api = scanApi([hit('r1', at('10'))], { r1: gone() }, [{ id: 'p1', replies: [Object.assign(said(false), { id: 'r1' })] }]);
  const lines = [];
  await scan(api, st, lines);
  assert.deepStrictEqual(st.flagged(), []);
  assert.deepStrictEqual(lines, ['channel mention r1 in T/C: found by both, a reply in p1, mentions him: no']);
});

test('a reply nowhere to be found is set aside; one the newest posts could not be read for is tried again', async () => {
  const st = createMentionState(memento(), T0);
  const api = scanApi([hit('r1', at('10'))], { r1: gone() }, [{ id: 'p1', replies: [{ id: 'x' }] }]);
  const lines = [];
  await scan(api, st, lines); await scan(api, st, lines);
  assert.deepStrictEqual(api.calls.filter((c) => c[0] !== 'search'), [['get', 'T', 'C', 'r1', null], ['posts', 'T', 'C', 20]], 'looked for once');
  assert.deepStrictEqual(st.flagged(), []);
  assert.deepStrictEqual(lines, ['channel mention r1 in T/C: found by both, not a post and not among the newest threads']);
  const st2 = createMentionState(memento(), T0);
  const api2 = scanApi([hit('r1', at('10'))], { r1: gone() }, Object.assign(new Error('down'), { status: 503 }));
  await scan(api2, st2, []); await scan(api2, st2, []);
  assert.strictEqual(api2.calls.filter((c) => c[0] === 'posts').length, 2, 'tried again next pass');
  assert.deepStrictEqual(st2.flagged(), []);
});

test('a reply the search itself placed (replyToId) that is gone is set aside without looking further', async () => {
  const st = createMentionState(memento(), T0);
  const api = scanApi([hit('r1', at('10'), { replyToId: 'p1' })], { 'p1/r1': gone() }, [{ id: 'p1', replies: [Object.assign(said(true), { id: 'r1' })] }]);
  await scan(api, st, []); await scan(api, st, []);
  assert.deepStrictEqual(api.calls.filter((c) => c[0] !== 'search'), [['get', 'T', 'C', 'r1', 'p1']]);
});

// ---- a failed read through the link, a refusal after another failure, and a link that is not a message link
test("a failed read through the link's root leaves the hit for the next pass, and the posts are not read", async () => {
  const st = createMentionState(memento(), T0);
  const link = 'https://teams.microsoft.com/l/message/19%3Achan%40thread.tacv2/r1?parentMessageId=p1';
  const api = scanApi([hit('r1', at('10'), { webUrl: link })], { r1: gone(), 'p1/r1': Object.assign(new Error('down'), { status: 503 }) }, [{ id: 'p1', replies: [] }]);
  await scan(api, st, []); await scan(api, st, []);
  assert.deepStrictEqual(api.calls.filter((c) => c[0] !== 'search'),
    [['get', 'T', 'C', 'r1', null], ['get', 'T', 'C', 'r1', 'p1'], ['get', 'T', 'C', 'r1', null], ['get', 'T', 'C', 'r1', 'p1']], 'tried again next pass');
  assert.deepStrictEqual(st.flagged(), []);
});

test('a refusal (400) after another failure is said too, and the search is not asked again', async () => {
  const st = createMentionState(memento(), T0);
  const hits = { '"Sean"': [], 'IsMentioned:true': Object.assign(new Error('down'), { status: 503 }) };
  const api = scanApi(hits, {});
  const lines = [];
  await scan(api, st, lines);
  hits['IsMentioned:true'] = Object.assign(new Error('bad'), { status: 400 });
  await scan(api, st, lines); await scan(api, st, lines);
  assert.deepStrictEqual(searches(api), ['"Sean"', 'IsMentioned:true', '"Sean"', 'IsMentioned:true', '"Sean"']);
  assert.deepStrictEqual(lines, [
    'channel mentions: the IsMentioned search failed (503 down); skipped this pass',
    'channel mentions: the IsMentioned search failed (400 bad); not asked again this session',
  ]);
});

test('a link that is not a Teams message link gives no root, whatever it carries', () => {
  assert.strictEqual(parentFromLink('https://teams.microsoft.com/l/channel/19%3Achan%40thread.tacv2/General?groupId=T&parentMessageId=p1', 'r1'), null);
  assert.strictEqual(parentFromLink('https://example.com/elsewhere?parentMessageId=p1', 'r1'), null);
});
