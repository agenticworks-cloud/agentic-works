'use strict';
const test = require('node:test'); const assert = require('node:assert');
const api = require('../src/api');

function fakeG(answer) {
  const calls = [];
  const rec = (method) => async (path, body) => { calls.push({ method, path, body }); return answer ? answer(method, path, body) : { value: [] }; };
  return { calls, get: rec('GET'), post: rec('POST'), action: rec('ACTION'), getAll: async (path, max) => { calls.push({ method: 'GETALL', path, max }); return []; } };
}
const CHAT = '19:7e2a91f04b6d4e8fa1b5d9e0f6a2b4d8@thread.v2';
const ENC = '19%3A7e2a91f04b6d4e8fa1b5d9e0f6a2b4d8%40thread.v2';

test('chatMessages encodes the chat id and returns next', async () => {
  const g = fakeG(() => ({ value: [{ id: 'm1' }], '@odata.nextLink': 'https://graph.microsoft.com/v1.0/n' }));
  assert.deepStrictEqual(await api.chatMessages(g, CHAT), { messages: [{ id: 'm1' }], next: 'https://graph.microsoft.com/v1.0/n' });
  assert.strictEqual(g.calls[0].path, `/chats/${ENC}/messages?$top=50`);
  await api.chatMessages(g, CHAT, { next: 'https://graph.microsoft.com/v1.0/n' });
  assert.strictEqual(g.calls[1].path, 'https://graph.microsoft.com/v1.0/n');
});

test('listChats asks for previews and members, newest first', async () => {
  const g = fakeG(() => ({ value: [{ id: 'c' }] }));
  assert.deepStrictEqual(await api.listChats(g), { chats: [{ id: 'c' }], more: false });
  assert.strictEqual(g.calls[0].path, '/me/chats?$expand=lastMessagePreview,members&$orderby=lastMessagePreview/createdDateTime desc&$top=50');
});

test('listChats follows Graph\'s next link for more pages, and says whether there are more still', async () => {
  const pages = { first: { value: [{ id: 'a' }], '@odata.nextLink': 'https://graph.microsoft.com/v1.0/n2' }, 'https://graph.microsoft.com/v1.0/n2': { value: [{ id: 'b' }], '@odata.nextLink': 'https://graph.microsoft.com/v1.0/n3' } };
  const g = fakeG((m, p) => pages[p.startsWith('/me/chats') ? 'first' : p]);
  assert.deepStrictEqual(await api.listChats(g, 2), { chats: [{ id: 'a' }, { id: 'b' }], more: true });
  assert.deepStrictEqual(g.calls.map((c) => c.path).slice(1), ['https://graph.microsoft.com/v1.0/n2']);
  const g1 = fakeG((m, p) => pages[p.startsWith('/me/chats') ? 'first' : p]);
  assert.deepStrictEqual(await api.listChats(g1), { chats: [{ id: 'a' }], more: true }, 'one page: more said, not read');
  // a chat Graph lists on two pages (the list moved between them) counts once
  const g2 = fakeG((m, p) => (p.startsWith('/me/chats') ? { value: [{ id: 'a' }], '@odata.nextLink': 'https://graph.microsoft.com/v1.0/n2' } : { value: [{ id: 'a' }, { id: 'c' }] }));
  assert.deepStrictEqual(await api.listChats(g2, 2), { chats: [{ id: 'a' }, { id: 'c' }], more: false });
});

test('markChatRead body', async () => {
  const g = fakeG(() => null);
  await api.markChatRead(g, CHAT, 'me-id', 'tid');
  assert.deepStrictEqual(g.calls[0], { method: 'POST', path: `/chats/${ENC}/markChatReadForUser`, body: { user: { id: 'me-id', tenantId: 'tid' } } });
});

test('sending bodies are html', async () => {
  const g = fakeG(() => ({ id: 'n' }));
  await api.sendChatMessage(g, CHAT, 'hi<br>x');
  await api.postChannelMessage(g, 'T', '19:c@thread.tacv2', 'p');
  await api.replyToPost(g, 'T', '19:c@thread.tacv2', '171', 'r');
  assert.deepStrictEqual(g.calls.map((c) => [c.path, c.body]), [
    [`/chats/${ENC}/messages`, { body: { contentType: 'html', content: 'hi<br>x' } }],
    ['/teams/T/channels/19%3Ac%40thread.tacv2/messages', { body: { contentType: 'html', content: 'p' } }],
    ['/teams/T/channels/19%3Ac%40thread.tacv2/messages/171/replies', { body: { contentType: 'html', content: 'r' } }],
  ]);
});

test('channel reads', async () => {
  const g = fakeG((m, p) => (p.includes('/messages?') ? { value: [{ id: 'p' }] } : { id: 'x' }));
  assert.deepStrictEqual(await api.channelMessages(g, 'T', '19:c@thread.tacv2'), { posts: [{ id: 'p' }], next: null });
  await api.channelMessage(g, 'T', '19:c@thread.tacv2', '5');
  await api.channelMessage(g, 'T', '19:c@thread.tacv2', '6', '5');
  await api.postReplies(g, 'T', '19:c@thread.tacv2', '5', { top: 20 });
  assert.deepStrictEqual(g.calls.map((c) => c.path), [
    '/teams/T/channels/19%3Ac%40thread.tacv2/messages?$top=20&$expand=replies',
    '/teams/T/channels/19%3Ac%40thread.tacv2/messages/5',
    '/teams/T/channels/19%3Ac%40thread.tacv2/messages/5/replies/6',
    '/teams/T/channels/19%3Ac%40thread.tacv2/messages/5/replies?$top=20',
  ], 'Graph refuses $expand=replies on a single message: replies come from /replies');
});

test('teams and channels', async () => {
  const g = fakeG(() => ({ value: [{ id: 'a' }] }));
  assert.deepStrictEqual(await api.joinedTeams(g), [{ id: 'a' }]);
  assert.deepStrictEqual(await api.channels(g, 'T'), [{ id: 'a' }]);
  assert.deepStrictEqual(g.calls.map((c) => c.path), ['/me/joinedTeams', '/teams/T/channels']);
});

test('searchMessages request and hits', async () => {
  const g = fakeG(() => ({ value: [{ hitsContainers: [{ hits: [{ resource: { id: 'h' } }] }] }] }));
  assert.deepStrictEqual(await api.searchMessages(g, '"Sean Ahn"'), [{ resource: { id: 'h' } }]);
  assert.deepStrictEqual(g.calls[0], { method: 'POST', path: '/search/query', body: { requests: [{ entityTypes: ['chatMessage'], query: { queryString: '"Sean Ahn"' }, from: 0, size: 25 }] } });
  const empty = fakeG(() => ({ value: [{ hitsContainers: [{}] }] }));
  assert.deepStrictEqual(await api.searchMessages(empty, 'x'), []);
});

test('me: the id, the names and the address', async () => {
  const g = fakeG(() => ({ id: 'u', displayName: 'Sean Ahn', givenName: 'Sean', mail: 'x', userPrincipalName: 'y' }));
  assert.deepStrictEqual(await api.me(g), { id: 'u', displayName: 'Sean Ahn', givenName: 'Sean', mail: 'x' });
  const bare = fakeG(() => ({ id: 'u', displayName: 'Sean Ahn', userPrincipalName: 'y' }));
  assert.deepStrictEqual(await api.me(bare), { id: 'u', displayName: 'Sean Ahn', givenName: null, mail: 'y' }, 'the principal name stands in for a missing mail; no givenName is null');
});

test('sendChatMessage carries mentions when given', async () => {
  const g = fakeG(() => ({ id: 'n' }));
  const m = [{ id: 0, mentionText: 'A', mentioned: { user: { id: 'a', displayName: 'A', userIdentityType: 'aadUser' } } }];
  await api.sendChatMessage(g, CHAT, '<at id="0">A</at>', m);
  assert.deepStrictEqual(g.calls[0].body, { body: { contentType: 'html', content: '<at id="0">A</at>' }, mentions: m });
  await api.sendChatMessage(g, CHAT, 'x');
  assert.deepStrictEqual(g.calls[1].body, { body: { contentType: 'html', content: 'x' } }, 'no mentions key without mentions');
});

// ---- starting a 1:1
test('findPeople searches the directory by name or mail, quotes escaped', async () => {
  const g = fakeG(() => ({ value: [{ id: 'u1', displayName: 'Nora Lane', mail: 'nora@x.com' }] }));
  assert.deepStrictEqual(await api.findPeople(g, "O'Na"), [{ id: 'u1', displayName: 'Nora Lane', mail: 'nora@x.com' }]);
  const q = "O''Na";
  assert.strictEqual(g.calls[0].path, `/users?$filter=${encodeURIComponent(`startswith(displayName,'${q}') or startswith(givenName,'${q}') or startswith(surname,'${q}') or startswith(mail,'${q}')`)}&$select=id,displayName,mail&$top=8`);
});

test('startChat asks for a 1:1 with both people (Graph reuses an existing one)', async () => {
  const g = fakeG(() => ({ id: '19:a_b@unq.gbl.spaces' }));
  assert.deepStrictEqual(await api.startChat(g, 'me', 'u1'), { id: '19:a_b@unq.gbl.spaces' });
  const m = (id) => ({ '@odata.type': '#microsoft.graph.aadUserConversationMember', roles: ['owner'], 'user@odata.bind': `https://graph.microsoft.com/v1.0/users('${id}')` });
  assert.deepStrictEqual(g.calls[0], { method: 'POST', path: '/chats', body: { chatType: 'oneOnOne', members: [m('me'), m('u1')] } });
});

test('softDelete and undo: chat, post and reply paths, no body', async () => {
  const g = fakeG(() => null);
  const C = '19:c@thread.tacv2', CE = '19%3Ac%40thread.tacv2';
  await api.softDelete(g, { kind: 'chat', userId: 'me-id', chatId: CHAT, id: '171' });
  await api.softDelete(g, { kind: 'chat', userId: 'me-id', chatId: CHAT, id: '171' }, { undo: true });
  await api.softDelete(g, { kind: 'channel', teamId: 'T', channelId: C, id: '172' });
  await api.softDelete(g, { kind: 'channel', teamId: 'T', channelId: C, id: '173', postId: '172' }, { undo: true });
  assert.deepStrictEqual(g.calls.map((c) => [c.method, c.path, c.body]), [
    ['ACTION', `/users/me-id/chats/${ENC}/messages/171/softDelete`, undefined],
    ['ACTION', `/users/me-id/chats/${ENC}/messages/171/undoSoftDelete`, undefined],
    ['ACTION', `/teams/T/channels/${CE}/messages/172/softDelete`, undefined],
    ['ACTION', `/teams/T/channels/${CE}/messages/172/replies/173/undoSoftDelete`, undefined],
  ]);
});

test('one chat message; a quote reply in a chat; a channel reply with attachments', async () => {
  const g = fakeG(() => ({ id: 'n' }));
  const ref = [{ id: '173', contentType: 'messageReference', content: '{}' }];
  await api.chatMessage(g, CHAT, '171');
  await api.replyWithQuote(g, CHAT, '171', 'hi', [{ id: 0, mentionText: 'Ben' }]);
  await api.replyWithQuote(g, CHAT, '171', 'hi');
  await api.replyToPost(g, 'T', '19:c@thread.tacv2', '172', 'r', ref);
  assert.deepStrictEqual(g.calls.map((c) => [c.method, c.path, c.body]), [
    ['GET', `/chats/${ENC}/messages/171`, undefined],
    ['POST', `/chats/${ENC}/messages/replyWithQuote`, { messageIds: ['171'], replyMessage: { body: { contentType: 'html', content: 'hi' }, mentions: [{ id: 0, mentionText: 'Ben' }] } }],
    ['POST', `/chats/${ENC}/messages/replyWithQuote`, { messageIds: ['171'], replyMessage: { body: { contentType: 'html', content: 'hi' } } }],
    ['POST', '/teams/T/channels/19%3Ac%40thread.tacv2/messages/172/replies', { body: { contentType: 'html', content: 'r' }, attachments: ref }],
  ]);
});

test('images go with a message of any kind as its hosted contents; one without any has no such key', async () => {
  const g = fakeG(() => ({ id: 'n' })), CHANNEL = '19:c@thread.tacv2';
  const images = [{ '@microsoft.graph.temporaryId': '1', contentBytes: 'iVBORw==', contentType: 'image/png' }];
  const ben = [{ id: 0, mentionText: 'Ben' }], ref = [{ id: '173', contentType: 'messageReference', content: '{}' }];
  await api.sendChatMessage(g, CHAT, 'a', undefined, images);
  await api.sendChatMessage(g, CHAT, 'b', ben, images);
  await api.replyWithQuote(g, CHAT, '171', 'c', undefined, images);
  await api.postChannelMessage(g, 'T', CHANNEL, 'd', images);
  await api.replyToPost(g, 'T', CHANNEL, '172', 'e', undefined, images);
  await api.replyToPost(g, 'T', CHANNEL, '172', 'f', ref, images);
  await api.sendChatMessage(g, CHAT, 'g', [], []);
  const body = (content) => ({ body: { contentType: 'html', content }, hostedContents: images });
  assert.deepStrictEqual(g.calls.map((c) => c.body), [body('a'), { ...body('b'), mentions: ben }, { messageIds: ['171'], replyMessage: body('c') },
    body('d'), body('e'), { ...body('f'), attachments: ref }, { body: { contentType: 'html', content: 'g' } }]);
});
