'use strict';
const test = require('node:test'); const assert = require('node:assert');
const M = require('../src/model');

const ME = 'me';
const mem = (userId, displayName) => ({ userId, displayName });
const msg = (id, from, at, html) => ({ id, createdDateTime: at, from: from ? { user: { id: from, displayName: from === ME ? 'Sean Ahn' : 'Ben Doe' } } : null, body: { content: html || 'x' } });
const group = { chatType: 'group', topic: null, members: [mem(ME, 'Sean Ahn'), mem('a', 'Dana White'), mem('b', 'Ben Doe'), mem('c', 'Kai Mori'), mem('d', 'Yuki Sato'), mem('e', 'Ana Ruiz')] };

test('chatName', () => {
  assert.strictEqual(M.chatName({ chatType: 'group', topic: 'Design Team Chat', members: group.members }, ME), 'Design Team Chat');
  assert.strictEqual(M.chatName({ chatType: 'oneOnOne', members: [mem(ME, 'Sean Ahn'), mem('t', 'Ted Tran')] }, ME), 'Ted Tran');
  assert.strictEqual(M.chatName(group, ME), 'Ana, Ben, Dana, +2');
  assert.strictEqual(M.chatName({ chatType: 'group', members: [mem(ME, 'Sean Ahn'), mem('a', 'Ana Ruiz'), mem('t', 'Kai Mori')] }, ME), 'Ana, Kai');
  assert.strictEqual(M.chatName({ chatType: 'oneOnOne', members: [mem(ME, 'Sean Ahn')] }, ME), '(you)');
  assert.strictEqual(M.chatName({ chatType: 'group', members: [] }, ME), '(you)');
});

test('isUnread', () => {
  const read = '2026-11-17T10:00:00Z';
  assert.strictEqual(M.isUnread({ lastMessagePreview: msg('1', ME, '2026-11-17T11:00:00Z'), viewpoint: { lastMessageReadDateTime: read } }, ME), false, 'own last message');
  assert.strictEqual(M.isUnread({ lastMessagePreview: msg('1', 'b', '2026-11-17T11:00:00Z'), viewpoint: { lastMessageReadDateTime: read } }, ME), true);
  assert.strictEqual(M.isUnread({ lastMessagePreview: msg('1', 'b', '2026-11-17T09:00:00Z'), viewpoint: { lastMessageReadDateTime: read } }, ME), false);
  assert.strictEqual(M.isUnread({ lastMessagePreview: msg('1', 'b', '2026-11-17T09:00:00Z') }, ME), true, 'no viewpoint');
  assert.strictEqual(M.isUnread({}, ME), false, 'no messages');
});

test('isUnread and chatRow go by a read time given, in place of the one in the list', () => {
  const chat = { id: 'c', chatType: 'group', topic: 'Ops', lastMessagePreview: msg('1', 'b', '2026-11-17T11:00:00Z'), viewpoint: { lastMessageReadDateTime: '2026-11-17T10:00:00Z' } };
  const row = (read) => { const r = M.chatRow(chat, ME, { unreadCount: 2, read }); return [M.isUnread(chat, ME, read), r.unread, r.unreadCount]; };
  assert.deepStrictEqual(row('2026-11-17T11:00:00Z'), [false, false, null]);
  assert.deepStrictEqual(row('2026-11-17T10:59:00Z'), [true, true, 2]);
  assert.deepStrictEqual(row(undefined), [true, true, 2], "none given: the list's");
});

test('unreadCount: how many a chat\'s line shows, and "20+" for what one look at the chat doesn\'t reach', () => {
  const read = '2026-11-17T10:00:00Z', old = msg('0', 'b', '2026-11-17T09:00:00Z');
  const msgs = [msg('4', 'b', '2026-11-17T12:00:00Z'), msg('3', ME, '2026-11-17T11:30:00Z'), msg('2', 'b', '2026-11-17T11:00:00Z')];
  /** `n` unread ones, a minute apart, the newest first. */
  const many = (n, from = 'b') => Array.from({ length: n }, (_, i) => msg(`m${i}`, from, new Date(Date.parse(read) + (n - i) * 60000).toISOString()));
  assert.deepStrictEqual([M.unreadCount([...msgs, old], read, ME, true), M.unreadCount([...many(19), old], read, ME, true)], [2, 19], 'they reach back to what he has read');
  assert.strictEqual(M.unreadCount([msgs[0], msg('1', 'b', read)], read, ME, true), 1, 'up to the very message he read last');
  assert.deepStrictEqual([M.unreadCount(many(20), read, ME, true), M.unreadCount([...many(17), ...many(3, ME)], read, ME, true)], ['20+', '17+'], 'they don\'t, and there are more');
  assert.strictEqual(M.unreadCount(many(20, ME), read, ME, true), 0, 'none that it knows of');
  assert.deepStrictEqual([M.unreadCount(many(20), read, ME, false), ...[20, 23].map((n) => M.unreadCount([...many(n), old], read, ME, true))], ['20+', '20+', '20+'], 'nor does a look that brings them all say another number');
  for (const never of [null, undefined, '0001-01-01T00:00:00Z']) assert.deepStrictEqual([M.unreadCount(msgs, never, ME, false), M.unreadCount(many(20), never, ME, true)], [2, '20+'], 'a chat he has never read');
  assert.strictEqual(M.unreadCount([], read, ME, false), null, 'nothing to count');
});

test('previewLine', () => {
  assert.strictEqual(M.previewLine({ lastMessagePreview: msg('1', 'b', 'x', '<p>Since <b>April</b>?</p>') }, ME), 'Ben: Since April?');
  assert.strictEqual(M.previewLine({ lastMessagePreview: msg('1', ME, 'x', 'hi') }, ME), 'You: hi');
  assert.strictEqual(M.previewLine({ lastMessagePreview: msg('1', 'b', 'x', 'a'.repeat(200)) }, ME).length, 'Ben: '.length + 80);
  assert.strictEqual(M.previewLine({}, ME), '');
  assert.strictEqual(M.previewLine({ lastMessagePreview: Object.assign(msg('1', null, 'x', 'sys'), { from: null }) }, ME), 'sys');
});

test('mentionsUser', () => {
  assert.strictEqual(M.mentionsUser({ mentions: [{ mentioned: { user: { id: ME } } }] }, ME), true);
  assert.strictEqual(M.mentionsUser({ mentions: [{ mentioned: { user: { id: 'x' } } }, { mentioned: { conversation: { id: 'c' } } }] }, ME), false);
  assert.strictEqual(M.mentionsUser({}, ME), false);
});

test('mentionsUser: a reply that quotes one of his messages mentions him; a quote of another\'s, or his of his own, does not', () => {
  const reply = (from, quoted) => Object.assign(msg('r', from, '2026-11-17T11:00:00Z', '<attachment id="q"></attachment><p>Thanks. Is there an epic?</p>'), {
    attachments: [{ id: 'q', contentType: 'messageReference', content: JSON.stringify({ messageId: 'q', messagePreview: 'the plan is in the doc',
      messageSender: { application: null, device: null, user: { id: quoted, displayName: quoted === ME ? 'Sean Ahn' : 'Kai Mori' } } }) }] });
  assert.strictEqual(M.mentionsUser(reply('b', ME), ME), true, 'Teams records no mention for a quote');
  assert.strictEqual(M.mentionsUser(reply('b', 'c'), ME), false);
  assert.strictEqual(M.mentionsUser(reply(ME, ME), ME), false);
});

test('chatRow', () => {
  const chat = Object.assign({ id: 'c1', lastMessagePreview: msg('1', 'b', '2026-11-17T11:00:00Z', 'hey') }, group);
  assert.deepStrictEqual(M.chatRow(chat, ME, { mention: true, unreadCount: 3, counted: '2026-11-17T11:01:00Z' }), { kind: 'chat', id: 'c1', name: 'Ana, Ben, Dana, +2', preview: 'Ben: hey', tooltip: 'Ben Doe: hey', unread: true, unreadCount: 3, counted: '2026-11-17T11:01:00Z', mention: true, time: '2026-11-17T11:00:00Z', face: null, faces: [{ id: 'e', name: 'Ana Ruiz' }, { id: 'b', name: 'Ben Doe' }], meeting: false });
});

test('a chat with no topic keeps one name whatever order Teams lists its members in', () => {
  const a = { chatType: 'group', members: [mem(ME, 'Sean Ahn'), mem('t', 'Kai Mori'), mem('a', 'Ana Ruiz')] };
  const b = { chatType: 'group', members: [mem('a', 'Ana Ruiz'), mem(ME, 'Sean Ahn'), mem('t', 'Kai Mori')] };
  assert.strictEqual(M.chatName(a, ME), M.chatName(b, ME));
  assert.strictEqual(M.chatName(a, ME), 'Ana, Kai');
});

test('chatRow carries the whole last message for the tooltip', () => {
  const long = 'line one<br>' + 'x'.repeat(200);
  const r = M.chatRow(Object.assign({ id: 'c1', lastMessagePreview: msg('1', 'b', '2026-11-17T11:00:00Z', long) }, group), ME, {});
  assert.strictEqual(r.tooltip, 'Ben Doe: line one\n' + 'x'.repeat(200));
  assert.ok(r.preview.length < r.tooltip.length, 'the row itself stays short');
  assert.strictEqual(M.chatRow(Object.assign({ id: 'c2', lastMessagePreview: msg('2', ME, 'x', 'hi') }, group), ME, {}).tooltip, 'You: hi');
  assert.strictEqual(M.chatRow(Object.assign({ id: 'c5' }, group), ME, {}).tooltip, '');
  assert.strictEqual(M.chatRow(Object.assign({ id: 'c4', lastMessagePreview: msg('4', 'b', 'x', 'y'.repeat(3000)) }, group), ME, {}).tooltip.length, 'Ben Doe: '.length + 1000, 'capped at 1,000 characters');
});

test('a deleted last message reads as deleted, in the preview and the tooltip', () => {
  const del = (from) => Object.assign(msg('1', from, 'x', ''), { isDeleted: true });
  assert.strictEqual(M.previewLine({ lastMessagePreview: del(ME) }, ME), 'You: This message has been deleted.');
  assert.strictEqual(M.previewLine({ lastMessagePreview: del('b') }, ME), 'Ben: This message has been deleted.');
  assert.strictEqual(M.chatRow({ id: 'c', chatType: 'group', members: group.members, lastMessagePreview: del('b') }, ME).tooltip, 'Ben Doe: This message has been deleted.');
});

test('chatTabName: first name for a 1:1, first name and count for a group, the shortened topic, (you) alone', () => {
  const m = (userId, displayName) => ({ userId, displayName });
  const me = m(ME, 'Sean Ahn');
  assert.strictEqual(M.chatTabName({ chatType: 'oneOnOne', members: [me, m('t', 'Tessa Roy')] }, ME), 'Tessa');
  assert.strictEqual(M.chatTabName({ chatType: 'group', members: [me, m('t', 'Tessa Roy'), m('a', 'Ana Park'), m('k', 'Kenji Oda')] }, ME), 'Ana +2');
  assert.strictEqual(M.chatTabName({ chatType: 'group', members: [me, m('t', 'Tessa Roy'), m('a', 'Ana Park')] }, ME), 'Ana +1');
  assert.strictEqual(M.chatTabName({ chatType: 'group', members: [me, m('t', 'Tessa Roy')] }, ME), 'Tessa');
  const topic = M.chatTabName({ chatType: 'group', topic: 'Q4 <release> planning for the platform team', members: [me] }, ME);
  assert.strictEqual(topic, 'Q4 <release> planning…');
  assert.ok(topic.length <= 24);
  assert.strictEqual(M.chatTabName({ chatType: 'group', members: [me] }, ME), '(you)');
});

test('chatRow carries the other member as the face of a 1:1, and no single face for a group', () => {
  const one = { id: 'c9', chatType: 'oneOnOne', members: [{ userId: ME, displayName: 'Sean Ahn' }, { userId: 'u-ben', displayName: 'Ben Doe' }] };
  assert.strictEqual(M.chatRow(one, ME, {}).face, 'u-ben');
  assert.strictEqual(M.chatRow(one, ME, {}).faces, null);
  assert.strictEqual(M.chatRow(Object.assign({ id: 'c8' }, group), ME, {}).face, null);
  assert.strictEqual(M.chatRow({ id: 'c7', chatType: 'oneOnOne', members: [{ userId: ME, displayName: 'Sean Ahn' }] }, ME, {}).face, null, 'a chat with yourself');
});

test('a group chat shows two of the others, in the order its name lists them', () => {
  const r = M.chatRow(Object.assign({ id: 'c8' }, group), ME, {});
  assert.deepStrictEqual(r.faces, [{ id: 'e', name: 'Ana Ruiz' }, { id: 'b', name: 'Ben Doe' }]);
  assert.strictEqual(r.meeting, false);
  const named = M.chatRow({ id: 'c6', chatType: 'group', topic: 'Acme Team Chat', members: [mem(ME, 'Sean Ahn'), mem('t', 'Kim Lee'), mem('a', 'Ana Silva')] }, ME, {});
  assert.deepStrictEqual(named.faces, [{ id: 'a', name: 'Ana Silva' }, { id: 't', name: 'Kim Lee' }], 'a topic does not change who is shown');
});

test('a group chat with one other member shows that one photo, as a 1:1 does', () => {
  const r = M.chatRow({ id: 'c5', chatType: 'group', members: [mem(ME, 'Sean Ahn'), mem('k', 'Kai Mori')] }, ME, {});
  assert.strictEqual(r.face, 'k');
  assert.strictEqual(r.faces, null);
});

test('a meeting chat shows the calendar, not its members', () => {
  const r = M.chatRow({ id: 'c4', chatType: 'meeting', topic: 'Acme Stand Up', members: group.members }, ME, {});
  assert.strictEqual(r.meeting, true);
  assert.strictEqual(r.face, null);
  assert.strictEqual(r.faces, null);
});

test('members without a user id are never shown', () => {
  const r = M.chatRow({ id: 'c10', chatType: 'group', members: [mem(ME, 'Sean Ahn'), mem(null, 'Abe Guest'), mem('b', 'Ben Doe'), mem('d', 'Dana White')] }, ME, {});
  assert.deepStrictEqual(r.faces, [{ id: 'b', name: 'Ben Doe' }, { id: 'd', name: 'Dana White' }]);
});

test('the preview and the tooltip show the hidden form', () => {
  const K = ['AKIA', 'IOSFODNN7', 'EXAMPLE'].join('');
  const { hideText } = require('../src/secretHide');
  const hide = (t) => hideText(t, { exceptions: { ignore: [], allowed: [] } });
  const body = 'z'.repeat(70) + ' ' + K + ' tail';
  const chat = Object.assign({ id: 'c1', lastMessagePreview: msg('1', 'b', '2026-11-17T11:00:00Z', body) }, group);
  const r = M.chatRow(chat, ME, { hide });
  assert.ok(!r.preview.includes('AKIA') && !r.tooltip.includes('AKIA'));
  assert.ok(r.tooltip.includes('[secret ' + 'hidden: AWS access key]'));
  assert.ok(M.chatRow(chat, ME, {}).tooltip.includes(K), 'with no hide, as it was');
});

test('lastIsEvent: a chat whose last message is a system event (note 310, "Chats nobody wrote in")', () => {
  assert.strictEqual(M.lastIsEvent({ lastMessagePreview: { id: '1', messageType: 'systemEventMessage', from: null } }), true);
  assert.strictEqual(M.lastIsEvent({ lastMessagePreview: { id: '1', from: null, body: { content: '<systemEventMessage/>' } } }), true, 'no messageType: the body says so');
  assert.strictEqual(M.lastIsEvent({ lastMessagePreview: msg('1', 'b', '2026-11-17T11:00:00Z') }), false);
  assert.strictEqual(M.lastIsEvent({ lastMessagePreview: null }), false, 'no preview: left as it was');
});

test('unwritten: nobody wrote and nobody called', () => {
  const ev = (type) => ({ id: 'e', messageType: 'systemEventMessage', from: null, eventDetail: type ? { '@odata.type': type } : null });
  assert.strictEqual(M.unwritten([ev()]), true, 'only the chat being made');
  assert.strictEqual(M.unwritten([ev('#microsoft.graph.membersAddedEventMessageDetail')]), true);
  assert.strictEqual(M.unwritten([]), true);
  assert.strictEqual(M.unwritten([ev('#microsoft.graph.membersAddedEventMessageDetail'), Object.assign(msg('1', 'b', '2026-11-17T11:00:00Z'), { messageType: 'message' })]), false, 'a person wrote');
  assert.strictEqual(M.unwritten([{ id: 'a', messageType: 'message', from: { application: { id: 'w' } } }]), false, 'an app wrote');
  assert.strictEqual(M.unwritten([{ id: 'd', messageType: 'message', from: null, deletedDateTime: '2026-11-17T11:00:00Z' }]), false, 'a message since deleted: Teams still shows the chat');
  assert.strictEqual(M.unwritten([ev('#microsoft.graph.callEndedEventMessageDetail')]), false, 'a call');
  assert.strictEqual(M.unwritten([ev('#microsoft.graph.callStartedEventMessageDetail')]), false);
});

test('personOf: the other person of a chat of two, with his address and company; nobody for a group or a meeting', () => {
  const { personOf } = require('../src/model');
  const m = (userId, o) => ({ userId, displayName: userId, ...o });
  const two = { chatType: 'oneOnOne', members: [m('me', { email: 'me@example.com' }), m('ben', { email: 'ben@example.com', tenantId: 't' })] };
  assert.deepStrictEqual(personOf(two, 'me'), { id: 'ben', mail: 'ben@example.com', tenantId: 't' });
  assert.deepStrictEqual(personOf({ chatType: 'oneOnOne', members: [m('me'), m('ben')] }, 'me'), { id: 'ben', mail: null, tenantId: null });
  assert.strictEqual(personOf({ chatType: 'group', members: [m('me'), m('ben'), m('mia')] }, 'me'), null);
  assert.strictEqual(personOf({ chatType: 'meeting', members: [m('me'), m('ben')] }, 'me'), null);
  assert.strictEqual(personOf({ chatType: 'oneOnOne', members: [m('me')] }, 'me'), null);
});
